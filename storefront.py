"""Local gateway to the Next.js App Router. Only this process owns browser sessions."""
import atexit
from http.client import HTTPConnection, HTTPException
import json
import logging
import os
from pathlib import Path
import secrets
import sqlite3
import subprocess
from threading import Lock, Thread
from queue import Queue, Empty
from urllib.parse import quote

from flask import current_app, g, request, session, Response, abort

ROOT=Path(__file__).resolve().parent
_lock=Lock()
_worker=None
_port=None
_secret=None
development=False

def policy(nonce):
    extra=" 'unsafe-eval'" if development else ""
    return ("default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; "
            "object-src 'none'; script-src 'self' 'nonce-"+nonce+"'"+extra)

def stop():
    global _worker
    if _worker:
        _worker.stdin.close()
        try:
            _worker.wait(timeout=4)
        except subprocess.TimeoutExpired:
            _worker.terminate()
            _worker.wait()
        _worker.stdout.close()
        _worker=None

atexit.register(stop)

def start():
    global _worker,_port,_secret
    with _lock:
        if _worker and _worker.poll() is None:
            return _port,_secret
        stop()
        if not development and not (ROOT/".next"/"BUILD_ID").is_file():
            raise OSError("Run npm run build first.")
        _secret=secrets.token_urlsafe(32)
        env=dict(os.environ,NEXT_TELEMETRY_DISABLED="1",RICE_RENDER_KEY=_secret,
                 RICE_DEV=str(int(development)),NODE_ENV="development" if development else "production")
        _worker=subprocess.Popen(["node","render-server.mjs"],cwd=ROOT,env=env,
            stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=None,
            creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0))
        ready=Queue()
        def listen(stream):
            for line in stream:
                if line.startswith(b"READY "):
                    ready.put(int(line.split()[1]))
            ready.put(None)
        Thread(target=listen,args=(_worker.stdout,),daemon=True).start()
        try:
            _port=ready.get(timeout=60)
        except Empty:
            stop()
            raise OSError("Next.js startup timed out") from None
        if not _port:
            raise OSError("Next.js failed to start")
        return _port,_secret

def exchange(path,payload=None):
    port,key=start()
    conn=HTTPConnection("127.0.0.1",port,timeout=90 if development else 20)
    headers={"Authorization":key}
    if payload is not None:
        headers["Content-Security-Policy"]=policy(g.nonce)
    try:
        conn.request("POST" if payload is not None else "GET",path,payload,headers)
        response=conn.getresponse()
        return response.status,response.getheader("Content-Type",""),response.read()
    finally:
        conn.close()

def asset(filename):
    if any(part in ("",".","..") for part in filename.split("/")) or "\\" in filename:
        abort(404)
    try:
        status,mime,body=exchange("/_next/static/"+quote(filename,safe="/"))
    except (OSError, HTTPException):
        return Response(status=503)
    if status!=200 or "text/html" in mime:
        return Response(status=404)
    return Response(body,content_type=mime)

def project(value):
    if isinstance(value,sqlite3.Row):
        value=dict(value)
    if isinstance(value,dict):
        return {k:project(v) for k,v in value.items()}
    if isinstance(value,(list,tuple)):
        return [project(v) for v in value]
    if type(value) is int and abs(value)>9007199254740991:
        return str(value)
    return value

# Pass only the active workspace's rows across the server boundary.
PANELS={
    "catalogue":"items profiles rules pools q", "stock":"items pools",
    "purchasing":"suppliers purchases pools receipts", "accounts":"collector bills expenses reversible",
    "customers":"leads history decisions activity stages today assignees", "activity":"alerts audit q",
    "reports":"sales products entries closed trial q through today balances",
    "team":"team_roles members","issued":"issued","prices":"preview","settings":""
}

def order(data):
    result={k:data.get(k) for k in ("destination","currency","area","method","terms","total","fee")}
    result["lines"]=[{k:r[k] for k in ("name","pack","qty","price")} for r in data["lines"]]
    return result

def page_view(mode,title,**values):
    # Use only explicitly provided application context, never the Flask session or request objects.
    common=current_app.extensions["rice_context"]()
    section=values.get("section")
    if mode=="workspace":
        values={k:values[k] for k in PANELS[section].split()}
        values.update(section=section,edit=request.args.get("edit",""))
        if "team_roles" in values:
            values["team_roles"]=list(values["team_roles"])
    if mode in ("workspace","admin"):
        common["sections"]=current_app.extensions["rice_sections"]
    if mode=="team":
        values["records"]=[list(row) for row in values["records"]]
    if mode in ("review","receipt"):
        values["data"]=order(values["data"])
    if mode=="admin":
        for entry in values["orders"]:
            entry["data"]=order(entry["data"])
    if mode not in ("home","about","policies") and section!="settings":
        common["display"]=None
    payload=project(dict(common,**values,mode=mode,title=title,path=request.path,csrf=session.get("csrf","")))
    g.nonce=secrets.token_urlsafe(24)
    try:
        return render(payload)
    except (OSError,HTTPException):
        logging.error("Next.js page unavailable. Check the local build and renderer.")
        return Response("Store temporarily unavailable. Please retry.",status=503,mimetype="text/plain")

def render(payload):
    status,mime,body=exchange("/"+payload["mode"],json.dumps(payload).encode())
    if status!=200 or "text/html" not in mime or b'<main id="main"' not in body:
        raise OSError("Invalid Next.js response")
    return Response(body,content_type=mime)
