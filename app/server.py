import os
import sys
from flask import Flask, render_template
from flask_socketio import SocketIO, emit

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

app.config["SECRET_KEY"] = "cloud-render-c-engine-secret"

socketio = SocketIO(app, cors_allowed_origins="*", async_mode="threading")

engine = CMathEngine()
mesh_repo = MeshRepo(os.path.join(BASE_DIR, "data"))

curr_model_id = "torus_sample"
active_mesh = mesh_repo.get_model(curr_model_id)
engine.load_vertices_to_buf(active_mesh.vertices)

@app.route("/")
def index():
    return render_template("index.html")

@socketio.on("connect")
def handle_connect():
    emit("models_list", {
        "models" : mesh_repo.list_models_info(),
        "current" : curr_model_id
    })
    emit("mesh_topology", {
        "model_id" : curr_model_id,
        "name" : active_mesh.name,
        "vertex_count" : active_mesh.v_count,
        "edge_count" : active_mesh.edge_count,
        "vertices" : active_mesh.vertices,
        "edges" : active_mesh.edges
    })

@socketio.on("select_model")
def handle_select_model(data):
    global curr_model_id, active_mesh
    req_id = data.get("model_id", "torus_sample")
    active_mesh = mesh_repo.get_model(req_id)
    curr_model_id = req_id

    engine.load_vertices_to_buf(active_mesh.vertices)

    emit("mesh_topology", {
        "model_id" : curr_model_id,
        "name" : active_mesh.name,
        "vertex_count" : active_mesh.v_count,
        "edge_count" : active_mesh.edge_count,
        "vertices" : active_mesh.vertices,
        "edges" : active_mesh.edges
    })

@socketio.on("render_frame")
def handle_render_frame(data):
    coords, mvp, ns = engine.compute_projection(
        angle_x = float(data.get("rx", 0.0)),
        angle_y = float(data.get("ry", 0.0)),
        angle_z = float(data.get("rz", 0.0)),
        scale = float(data.get("scale", 1.0)),
        cam_distance = float(data.get("cam_dist", 4.0)),
        projection_mode = int(data.get("proj_mode", 0)),
        width = float(data.get("width", 1280.0)),
        height = float(data.get("height", 720.0))
    )

    emit("frame_result", {
        "coords" : coords,
        "mvp" : mvp,
        "time_ns" : ns,
        "client_ts" : data.get("client_ts", 0)
    })

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8000))
    print(f"[CLOUDRENDER] сервер запущен: http://localhost:{port}")
    socketio.run(app, host="0.0.0.0", port=port, debug=False, allow_unsafe_werkzeug=True)