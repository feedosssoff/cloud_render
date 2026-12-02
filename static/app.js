const canvas = document.getElementById("render-canvas");
const ctx = canvas.getContext("2d");

const connDot = document.getElementById("conn-dot");
const modelSelect = document.getElementById("model-select");
const statVerts = document.getElementById("stat-verts");
const statEdges = document.getElementById("stat-edges");
const camDistInput = document.getElementById("cam-dist");
const camDistVal = document.getElementById("cam-dist-val");
const scaleInput = document.getElementById("model-scale");
const scaleVal = document.getElementById("model-scale-val");
const autoRotateInput = document.getElementById("auto-rotate");
const resetBtn = document.getElementById("reset-cam");
const mvpGrid = document.getElementById("mvp-grid");

const hudFps = document.getElementById("hud-fps");
const hudCalcLabel = document.getElementById("hud-calc-label");
const hudCalc = document.getElementById("hud-calc");
const hudRtt = document.getElementById("hud-rtt");
const hudAngles = document.getElementById("hud-angles");

const mvpCells = [];
for (let i = 0; i < 16; i++) {
    const div = document.createElement("div");
    div.className = "mvp-cell";
    div.textContent = "0.000";
    mvpGrid.appendChild(div);
    mvpCells.push(div);
}

let mode = "cloud";
let projMode = 0;
let rx = 0.45, ry = 0.65, rz = 0.0;
let scale = 1.0;
let camDist = 4.0;
let autoRotate = true;

let width = 800, height = 600;
let vertices3D = [];
let edges = [];

let waiting = false;
let lastSend = 0;
let frames = 0;
let fpsTime = performance.now();

function resize() {
    width = canvas.parentElement.clientWidth || 800;
    height = canvas.parentElement.clientHeight || 600;
    canvas.width = width;
    canvas.height = height;
}
window.addEventListener("resize", resize);
resize();

function updateFps() {
    frames++;
    const now = performance.now();
    if (now - fpsTime >= 500) {
        hudFps.textContent = Math.round((frames * 1000) / (now - fpsTime));
        frames = 0;
        fpsTime = now;
    }
}

function showMvp(mvp) {
    if (!mvp) return;
    for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
            mvpCells[r * 4 + c].textContent = Number(mvp[r][c]).toFixed(3);
        }
    }
}

// --- Локальная математика на JS (копия math.c для сравнения) ---

function mulMat(a, b) {
    const out = new Array(16).fill(0);
    for (let i = 0; i < 4; i++) {
        const row = i * 4;
        for (let j = 0; j < 4; j++) {
            out[row + j] =
                a[row] * b[j] +
                a[row + 1] * b[4 + j] +
                a[row + 2] * b[8 + j] +
                a[row + 3] * b[12 + j];
        }
    }
    return out;
}

function rotX(a) {
    const c = Math.cos(a), s = Math.sin(a);
    return [1, 0, 0, 0,  0, c, -s, 0,  0, s, c, 0,  0, 0, 0, 1];
}

function rotY(a) {
    const c = Math.cos(a), s = Math.sin(a);
    return [c, 0, s, 0,  0, 1, 0, 0,  -s, 0, c, 0,  0, 0, 0, 1];
}

function rotZ(a) {
    const c = Math.cos(a), s = Math.sin(a);
    return [c, -s, 0, 0,  s, c, 0, 0,  0, 0, 1, 0,  0, 0, 0, 1];
}

function lookAt(eye, target, up) {
    let fx = eye[0] - target[0], fy = eye[1] - target[1], fz = eye[2] - target[2];
    let fl = Math.sqrt(fx * fx + fy * fy + fz * fz) || 1;
    fx /= fl; fy /= fl; fz /= fl;

    let rx_ = up[1] * fz - up[2] * fy;
    let ry_ = up[2] * fx - up[0] * fz;
    let rz_ = up[0] * fy - up[1] * fx;
    let rl = Math.sqrt(rx_ * rx_ + ry_ * ry_ + rz_ * rz_) || 1;
    rx_ /= rl; ry_ /= rl; rz_ /= rl;

    const ux = fy * rz_ - fz * ry_;
    const uy = fz * rx_ - fx * rz_;
    const uz = fx * ry_ - fy * rx_;

    return [
        rx_, ry_, rz_, -(rx_ * eye[0] + ry_ * eye[1] + rz_ * eye[2]),
        ux,  uy,  uz,  -(ux * eye[0] + uy * eye[1] + uz * eye[2]),
        fx,  fy,  fz,  -(fx * eye[0] + fy * eye[1] + fz * eye[2]),
        0,   0,   0,   1
    ];
}

function calcLocal() {
    const n = Math.floor(vertices3D.length / 3);
    if (n === 0) return null;

    const t0 = performance.now();

    const mScale = [scale, 0, 0, 0,  0, scale, 0, 0,  0, 0, scale, 0,  0, 0, 0, 1];
    const mModel = mulMat(mulMat(rotZ(rz), mulMat(rotY(ry), rotX(rx))), mScale);
    const mView = lookAt([0, 0, camDist], [0, 0, 0], [0, 1, 0]);

    const aspect = width / height;
    let mProj;
    if (projMode === 1) {
        const s = camDist * 0.6;
        const l = -s * aspect, r = s * aspect, b = -s, t = s, near = 0.1, far = 100;
        mProj = [
            2 / (r - l), 0, 0, -(r + l) / (r - l),
            0, 2 / (t - b), 0, -(t + b) / (t - b),
            0, 0, -2 / (far - near), -(far + near) / (far - near),
            0, 0, 0, 1
        ];
    } else {
        const f = 1 / Math.tan((60 * Math.PI) / 360);
        const nf = 1 / (0.1 - 100);
        mProj = [
            f / aspect, 0, 0, 0,
            0, f, 0, 0,
            0, 0, (100 + 0.1) * nf, 2 * 100 * 0.1 * nf,
            0, 0, -1, 0
        ];
    }

    const mvp = mulMat(mProj, mulMat(mView, mModel));
    const coords = new Array(n * 2);
    const hw = width / 2, hh = height / 2;

    for (let i = 0; i < n; i++) {
        const vx = vertices3D[i * 3];
        const vy = vertices3D[i * 3 + 1];
        const vz = vertices3D[i * 3 + 2];

        const x = mvp[0] * vx + mvp[1] * vy + mvp[2] * vz + mvp[3];
        const y = mvp[4] * vx + mvp[5] * vy + mvp[6] * vz + mvp[7];
        let w = mvp[12] * vx + mvp[13] * vy + mvp[14] * vz + mvp[15];
        if (Math.abs(w) < 1e-5) w = 1e-5;

        coords[i * 2] = (x / w + 1) * hw;
        coords[i * 2 + 1] = (1 - y / w) * hh;
    }

    const dt = performance.now() - t0;
    const mvp4x4 = [
        mvp.slice(0, 4),
        mvp.slice(4, 8),
        mvp.slice(8, 12),
        mvp.slice(12, 16)
    ];
    return { coords, mvp4x4, dt };
}

// --- Отрисовка каркаса ---

function draw(coords) {
    ctx.clearRect(0, 0, width, height);
    if (!coords || edges.length === 0) return;

    ctx.strokeStyle = mode === "cloud" ? "#58a6ff" : "#f0a04b";
    ctx.lineWidth = edges.length > 10000 ? 0.8 : 1.2;
    ctx.beginPath();

    for (let i = 0; i < edges.length; i += 2) {
        const a = edges[i] * 2;
        const b = edges[i + 1] * 2;
        const x1 = coords[a], y1 = coords[a + 1];
        const x2 = coords[b], y2 = coords[b + 1];
        if (Math.abs(x1) > 10000 || Math.abs(y1) > 10000 || Math.abs(x2) > 10000 || Math.abs(y2) > 10000) {
            continue;
        }
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
    }
    ctx.stroke();
}

// --- WebSocket ---

const socket = io();

socket.on("connect", () => {
    connDot.classList.add("online");
    waiting = false;
});

socket.on("disconnect", () => {
    connDot.classList.remove("online");
    waiting = false;
});

socket.on("models_list", (data) => {
    modelSelect.innerHTML = "";
    for (const m of data.models) {
        const opt = document.createElement("option");
        opt.value = m.id;
        opt.textContent = m.name;
        if (m.id === data.current) opt.selected = true;
        modelSelect.appendChild(opt);
    }
});

socket.on("mesh_topology", (data) => {
    vertices3D = data.vertices || [];
    edges = data.edges || [];
    statVerts.textContent = data.vertex_count;
    statEdges.textContent = data.edge_count;
    waiting = false;
});

socket.on("frame_result", (data) => {
    waiting = false;
    if (mode !== "cloud") return;

    const rtt = performance.now() - data.client_ts;
    hudRtt.textContent = rtt.toFixed(1) + " мс";
    hudCalc.textContent = Number(data.time_ns).toFixed(3) + " мс";
    showMvp(data.mvp);

    // Работает и с JSON-массивом, и с бинарным Float32Array
    let coords = data.coords;
    if (coords instanceof ArrayBuffer) {
        coords = new Float32Array(coords);
    } else if (ArrayBuffer.isView(coords)) {
        coords = new Float32Array(coords.buffer, coords.byteOffset, coords.byteLength / 4);
    }

    draw(coords);
    updateFps();
});

// --- Управление ---

let dragging = false, lx = 0, ly = 0;

canvas.addEventListener("pointerdown", (e) => {
    dragging = true;
    lx = e.clientX;
    ly = e.clientY;
});

window.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    ry += (e.clientX - lx) * 0.01;
    rx += (e.clientY - ly) * 0.01;
    lx = e.clientX;
    ly = e.clientY;
});

window.addEventListener("pointerup", () => {
    dragging = false;
});

canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    camDist = Math.min(10, Math.max(1.8, camDist + e.deltaY * 0.003));
    camDistInput.value = camDist.toFixed(1);
    camDistVal.textContent = camDist.toFixed(1);
}, { passive: false });

modelSelect.addEventListener("change", () => {
    socket.emit("select_model", { model_id: modelSelect.value });
});

document.querySelectorAll("#engine-switch .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
        document.querySelectorAll("#engine-switch .seg-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        mode = btn.dataset.mode;
        waiting = false;
        hudCalcLabel.textContent = mode === "cloud" ? "Ядро C" : "Локально JS";
        if (mode === "local") hudRtt.textContent = "-";
    });
});

document.querySelectorAll("#proj-switch .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
        document.querySelectorAll("#proj-switch .seg-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        projMode = Number(btn.dataset.proj);
    });
});

camDistInput.addEventListener("input", () => {
    camDist = parseFloat(camDistInput.value);
    camDistVal.textContent = camDist.toFixed(1);
});

scaleInput.addEventListener("input", () => {
    scale = parseFloat(scaleInput.value);
    scaleVal.textContent = scale.toFixed(2);
});

autoRotateInput.addEventListener("change", () => {
    autoRotate = autoRotateInput.checked;
});

resetBtn.addEventListener("click", () => {
    rx = 0.45; ry = 0.65; rz = 0;
    scale = 1.0; camDist = 4.0;
    scaleInput.value = "1.0"; scaleVal.textContent = "1.00";
    camDistInput.value = "4.0"; camDistVal.textContent = "4.0";
});

// --- Цикл отрисовки ---

function loop() {
    if (autoRotate && !dragging) {
        ry += 0.012;
        rx += 0.005;
    }

    hudAngles.textContent = Math.round((rx * 180 / Math.PI) % 360) + "° / " + Math.round((ry * 180 / Math.PI) % 360) + "°";

    if (mode === "cloud") {
        const now = performance.now();
        if (socket.connected && (!waiting || now - lastSend > 500)) {
            waiting = true;
            lastSend = now;
            socket.emit("render_frame", {
                rx, ry, rz, scale,
                cam_dist: camDist,
                proj_mode: projMode,
                width, height,
                client_ts: now
            });
        }
    } else {
        const res = calcLocal();
        if (res) {
            hudCalc.textContent = res.dt.toFixed(3) + " мс";
            showMvp(res.mvp4x4);
            draw(res.coords);
            updateFps();
        }
    }

    requestAnimationFrame(loop);
}

requestAnimationFrame(loop);

