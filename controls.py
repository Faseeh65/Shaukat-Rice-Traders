"""Process-local limits for the single local training server."""
from collections import deque
from threading import Lock
import time


class Budget:
    def __init__(self):
        self.windows={}
        self.alerts={}
        self.lock=Lock()

    def admit(self,request):
        if request.method=="POST":
            if request.path in ("/admin","/admin/password","/team"):
                group,maximum="login",8
            elif request.endpoint=="enquiry":
                group,maximum="enquiry",10
            elif request.endpoint=="place":
                group,maximum="checkout",30
            else:
                group,maximum="write",100
        else:
            group,maximum="read",480
        with self.lock:
            now=time.monotonic()
            window=self.windows.setdefault(group,deque())
            while window and window[0]<=now-60:
                window.popleft()
            if len(window)>=maximum:
                return int(60-(now-window[0]))+1
            window.append(now)
        return 0


    def first_alert(self,endpoint):
        with self.lock:
            now=time.monotonic()
            if now<self.alerts.get(endpoint,0):
                return False
            self.alerts[endpoint]=now+60
            return True
