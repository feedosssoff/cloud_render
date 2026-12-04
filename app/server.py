import os
import sys
import json
import socket
import struct
import threading
from flask import Flask, render_template
from flask_sock import Sock

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from app.bridge import CMathEngine
from app.mesh import MeshRepo

app = Flask(
    __name__,
    template_folder = os.path.join(BASE_DIR, "templates"),
    static_folder = os.path.join(BASE_DIR, "static")
)

sock = Sock(app)

engine = CMathEngine()
mesh_repo = MeshRepo(os.path.join(BASE_DIR, "data"))
enginelock = threading.Lock()

curr_model_id = "torus_sample"
active_mesh = mesh_repo.get_model(curr_model_id)
engine.load_vertices_to_buf(active_mesh.vertices)

def mesh_payload():
    return {
        "type" : "mesh",
        "model_id" : curr_model_id,
        "name" : active_mesh.name,
        "vertex_count" : active_mesh.v_count,
        "edge_count" : active_mesh.edge_count,
        "vertices" : active_mesh.vertices,
        "edges" : active_mesh.edges
    }

@app.route("/")
def index():
    return render_template("index.html")

@sock.route("/ws")
def ws_handler(ws):
    global curr_model_id, active_mesh

    try:
        ws.sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
    except Exception:
        pass

    ws.send(json.dumps({
        "type" : "init",
        "models" : mesh_repo.list_models_info(),
        "current" : curr_model_id,
        "mesh" : mesh_payload()
    }))

    while True:
        msg = ws.receive()
        if msg is None:
            break

        if isinstance(msg, (bytes, bytearray)):
            if len(msg) != 40:
                continue
            
            client_ts, rx, ry, rz, scale, cam_dist, proj_mode, w, h = struct.unpack("<d8f", msg)

            with enginelock:
                mvp_bytes, coords_bytes, ms = engine.compute_projection(
                    angle_x=rx,
                    angle_y=ry,
                    angle_z=rz,
                    scale=scale,
                    cam_distance=cam_dist,
                    projection_mode=int(proj_mode),
                    width=w,
                    height=h
                )
            
            header = struct.pack("<dff", client_ts, ms, 0.0)
            ws.send(header + mvp_bytes + coords_bytes)
            continue

        data = json.loads(msg)
        cmd = data.get("type")

        if cmd == "select_model":
            req_id = data.get("model_id", "torus_sample")
            with enginelock:
                active_mesh = mesh_repo.get_model(req_id)
                curr_model_id = req_id
                engine.load_vertices_to_buf(active_mesh.vertices)
            ws.send(json.dumps(mesh_payload()))

        elif cmd == "benchmark":
            frames = int(data.get("frames", 200))
            with enginelock:
                total = engine.run_benchmark(
                    frames=frames,
                    scale=float(data.get("scale", 1.0)),
                    cam_distance=float(data.get("cam_dist", 4.0)),
                    projection_mode=int(data.get("proj_mode", 0)),
                    width=float(data.get("width", 1280.0)),
                    height=float(data.get("height", 720.0))
                )

            ws.send(json.dumps({
                "type" : "benchmark_result",
                "frames" : frames,
                "total_ms" : round(total, 2)
            }))


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8000))
    print(f"[CLOUDRENDER] server started: http://localhost:{port}")
    app.run(host="0.0.0.0", port=port, debug=False, threaded=True)

