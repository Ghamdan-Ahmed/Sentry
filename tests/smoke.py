"""Offline integration check. Uses the project's own trained models."""
from pathlib import Path
import sys, json, threading, math
from urllib.request import urlopen
from functools import partial
from http.server import ThreadingHTTPServer
root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
import server

def check(condition, message):
    if not condition:
        raise RuntimeError(message)

with ThreadingHTTPServer(('127.0.0.1', 0), partial(server.Handler, directory=str(root/'web'))) as http:
    threading.Thread(target=http.serve_forever, daemon=True).start()
    def get(path, payload=None):
        body = json.dumps(payload).encode() if payload else None
        with urlopen(f'http://127.0.0.1:{http.server_port}/'+path, body, timeout=30) as response:
            return response.read()
    try:
        status = json.loads(get('api/status'))
        check(status['ready'] and status['features']==33, 'Check model metadata')
        check(b'Sentry_Inspect.html' in get(''), 'Missing viewer link')
        check(b'CR1025' in get('Sentry_Inspect.html'), 'Missing hardware')
        rows = []
        for i in range(900):
            t = i/100
            u = max(0,t-7)
            pulse = 7*math.exp(-18*u)*math.sin(2*math.pi*26*u)
            rows.append(dict(time=t, contact=True, accel_x=.18*pulse, accel_y=.07*pulse,
                accel_z=.05+pulse, gyro_x=.045*pulse, gyro_y=.055*pulse, gyro_z=.018*pulse))
        result = json.loads(get('api/predict', {'samples':rows}))
        check('Knocking' in result['primary']['probabilities'], 'Missing knock class')
        check(result['fusion']['decision']=='Knocking', 'Brief impact regression')
        print('PASS - status, hardware viewer, model response and simulated knock')
    finally:
        http.shutdown()
