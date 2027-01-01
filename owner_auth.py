"""Supabase password verification for the loopback owner workspace."""
from http.client import HTTPSConnection, HTTPException
import json
import os
from pathlib import Path
from uuid import UUID


class AuthUnavailable(Exception):
    pass


class PasswordRejected(Exception):
    pass


def _request(method, path, body=None, token=None):
    settings = {}
    env = Path(__file__).with_name(".env.local")
    if env.is_file():
        for line in env.read_text(encoding="utf-8-sig").splitlines():
            name, _, value = line.partition("=")
            settings[name.strip()] = value.strip().strip("\"'")
    key = os.getenv("SUPABASE_PUBLISHABLE_KEY") or settings.get("SUPABASE_PUBLISHABLE_KEY", "")
    url = os.getenv("SUPABASE_URL") or settings.get("SUPABASE_URL", "")
    # Pin the destination and never follow redirects with owner credentials.
    host = "zxneqfnbwnoidciiybqw.supabase.co"
    if url.rstrip("/") != "https://" + host or not key.startswith("sb_publishable_"):
        raise AuthUnavailable
    headers = {"apikey": key, "Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    conn = HTTPSConnection(host, timeout=10)
    try:
        conn.request(method, path, json.dumps(body) if body is not None else None, headers)
        response = conn.getresponse()
        if response.status in (400, 401, 403, 422):
            if method == "PUT":
                raise PasswordRejected
            return None
        if response.status not in (200, 204):
            raise AuthUnavailable
        return json.loads(response.read()) if response.status == 200 else None
    except (OSError, HTTPException, ValueError):
        raise AuthUnavailable from None
    finally:
        conn.close()


def authenticate(email, password, *, owner=None, new_password=None):
    if not email or not password or len(email) > 320:
        return None
    result = _request("POST", "/auth/v1/token?grant_type=password",
                      {"email": email, "password": password})
    if not result or not result.get("access_token"):
        return None
    token = result["access_token"]
    try:
        user = result["user"]
        uid = str(UUID(user["id"]))
        if not user.get("email_confirmed_at") or (owner and owner != uid):
            return None
        # Never turn a first-factor session into a completed MFA login.
        if any(f.get("status") == "verified" for f in user.get("factors") or []):
            return None
        if _request("POST", "/rest/v1/rpc/rice_is_admin", {}, token) is not True:
            return None
        if new_password is not None:
            if not owner or len(new_password) < 12:
                raise PasswordRejected
            changed = _request("PUT", "/auth/v1/user",
                               {"password": new_password, "current_password": password}, token)
            if not changed or changed.get("id") != uid:
                raise PasswordRejected
        return uid
    finally:
        # Only the short-lived local session survives. Never sign out other devices.
        try:
            _request("POST", "/auth/v1/logout?scope=local", token=token)
        except AuthUnavailable:
            pass
