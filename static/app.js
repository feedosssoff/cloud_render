const $ = (id) => document.getElementById(id);
const canvas = $("render-canvas");
const ctx = canvas.getContext("2d");

const mvpCells = [];
for (let i = 0; i < 16; i++) {
    const d = document.createElement("div");
    d.className = "mvp-cell";
    d.textContent = "0.000";
    $("mvp-grid").appendChild(d);
    mvpCells.push(d);
}

let mode = "cloud", projMode = 0;
let rx = 0.45, ry = 0.65, scale = 1.0, camDist = 4.0;
let autoRotate = true, dragging = false, lx = 0, ly = 0;
let w = 800, h = 600;

let verts = new Float32Array(0);
let localCoords = new Float32Array(0);
let edges = [];

let ws = null, waiting = false, lastSend = 0;
let latestCoords = null, hasFrame = false;
let frames = 0, fpsTime = performance.now(), jsBenchMs = 0;

const reqBuf = new ArrayBuffer(40);
const reqView = new DataView(reqBuf);

function resize() {
    w = canvas.parentElement.clientWidth || 800;
    h = canvas.parentElement.clientHeight || 600;
    canvas.width = w;
    canvas.height = h;
}
window.addEventListener("resize", resize);
resize();

function tickFps() {
    frames++;
    const now = performance.now();
    if (now - fpsTime >= 500) {
        $("hud-fps").textContent = Math.round((frames * 1000) / (now - fpsTime));
        frames = 0;
        fpsTime = now;
    }
}

function showMvp(m) {
    for (let i = 0; i < 16; i++) mvpCells[i].textContent = Number(m[i]).toFixed(3);
}

function mul4(a, b) {
    const out = new Array(16);
    for (let i = 0; i < 4; i++) {
        const r = i * 4;
        for (let j = 0; j < 4; j++) {
            out[r + j] = a[r]*b[j] + a[r+1]*b[4+j] + a[r+2]*b[8+j] + a[r+3]*b[12+j];
        }
    }
    return out;
}

function calcLocal(ax = rx, ay = ry) {
    const n = verts.length / 3;
    if (n === 0) return null;
    const t0 = performance.now();

    const cx = Math.cos(ax), sx = Math.sin(ax);
    const cy = Math.cos(ay), sy = Math.sin(ay);
    const mRx = [1,0,0,0,  0,cx,-sx,0,  0,sx,cx,0,  0,0,0,1];
    const mRy = [cy,0,sy,0,  0,1,0,0,  -sy,0,cy,0,  0,0,0,1];
    const mS  = [scale,0,0,0,  0,scale,0,0,  0,0,scale,0,  0,0,0,1];
    const mV  = [1,0,0,0,  0,1,0,0,  0,0,1,-camDist,  0,0,0,1];

    const asp = w / h;
    let mP;
    if (projMode === 1) {
        const s = camDist * 0.6;
        mP = [1/(s*asp),0,0,0,  0,1/s,0,0,  0,0,-2/99.9,-100.1/99.9,  0,0,0,1];
    } else {
        const f = 1 / Math.tan(Math.PI / 6), nf = 1 / (0.1 - 100);
        mP = [f/asp,0,0,0,  0,f,0,0,  0,0,100.1*nf,20*nf,  0,0,-1,0];
    }

    const mvp = mul4(mP, mul4(mV, mul4(mul4(mRy, mRx), mS)));
    const hw = w / 2, hh = h / 2;

    for (let i = 0; i < n; i++) {
        const vx = verts[i*3], vy = verts[i*3+1], vz = verts[i*3+2];
        const x = mvp[0]*vx + mvp[1]*vy + mvp[2]*vz + mvp[3];
        const y = mvp[4]*vx + mvp[5]*vy + mvp[6]*vz + mvp[7];
        let cw = mvp[12]*vx + mvp[13]*vy + mvp[14]*vz + mvp[15];
        if (Math.abs(cw) < 1e-5) cw = 1e-5;
        localCoords[i*2] = (x / cw + 1) * hw;
        localCoords[i*2+1] = (1 - y / cw) * hh;
    }

    return { coords: localCoords, mvp, dt: performance.now() - t0 };
}

function draw(coords) {
    ctx.clearRect(0, 0, w, h);
    if (!coords || coords.length < (verts.length / 3) * 2) return;

    ctx.strokeStyle = mode === "cloud" ? "#58a6ff" : "#f0a04b";
    ctx.lineWidth = edges.length > 10000 ? 0.8 : 1.2;
    ctx.beginPath();
    for (let i = 0; i < edges.length; i += 2) {
        const a = edges[i] * 2, b = edges[i + 1] * 2;
        ctx.moveTo(coords[a], coords[a + 1]);
        ctx.lineTo(coords[b], coords[b + 1]);
    }
    ctx.stroke();
}

function loadMesh(m) {
    verts = new Float32Array(m.vertices || []);
    localCoords = new Float32Array((verts.length / 3) * 2);
    edges = m.edges || [];
    $("stat-verts").textContent = m.vertex_count;
    $("stat-edges").textContent = m.edge_count;
    latestCoords = null;
    hasFrame = false;
    waiting = false;
}

function connect() {
    const proto = location.protocol === "https:" ? "wss://" : "ws://";
    ws = new WebSocket(proto + location.host + "/ws");
    ws.binaryType = "arraybuffer";

    ws.onopen = () => { $("conn-dot").classList.add("online"); waiting = false; };
    ws.onclose = () => { $("conn-dot").classList.remove("online"); setTimeout(connect, 1000); };

    ws.onmessage = (e) => {
        if (e.data instanceof ArrayBuffer) {
            waiting = false;
            if (mode !== "cloud") return;
            const dv = new DataView(e.data);
            $("hud-rtt").textContent = Math.max(0, performance.now() - dv.getFloat64(0, true)).toFixed(1) + " мс";
            $("hud-calc").textContent = dv.getFloat32(8, true).toFixed(3) + " мс";
            showMvp(new Float32Array(e.data, 16, 16));
            latestCoords = new Float32Array(e.data, 80);
            hasFrame = true;
            return;
        }

        const msg = JSON.parse(e.data);
        if (msg.type === "init") {
            $("model-select").innerHTML = msg.models
                .map((m) => `<option value="${m.id}" ${m.id === msg.current ? "selected" : ""}>${m.name}</option>`)
                .join("");
            loadMesh(msg.mesh);
        } else if (msg.type === "mesh") {
            loadMesh(msg);
        } else if (msg.type === "benchmark_result") {
            const c = msg.total_ms;
            $("bench-res").textContent = `C: ${c} мс | JS: ${jsBenchMs.toFixed(2)} мс (в ${(jsBenchMs / c).toFixed(1)}x)`;
            $("bench-btn").disabled = false;
        }
    };
}
connect();

canvas.onpointerdown = (e) => { dragging = true; lx = e.clientX; ly = e.clientY; };
window.onpointermove = (e) => {
    if (!dragging) return;
    ry += (e.clientX - lx) * 0.01;
    rx += (e.clientY - ly) * 0.01;
    lx = e.clientX; ly = e.clientY;
};
window.onpointerup = () => { dragging = false; };

canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    camDist = Math.min(10, Math.max(1.8, camDist + e.deltaY * 0.003));
    $("cam-dist").value = $("cam-dist-val").textContent = camDist.toFixed(1);
}, { passive: false });

$("model-select").onchange = (e) => ws.send(JSON.stringify({ type: "select_model", model_id: e.target.value }));
$("cam-dist").oninput = (e) => { camDist = +e.target.value; $("cam-dist-val").textContent = camDist.toFixed(1); };
$("model-scale").oninput = (e) => { scale = +e.target.value; $("model-scale-val").textContent = scale.toFixed(2); };
$("auto-rotate").onchange = (e) => { autoRotate = e.target.checked; };

$("reset-cam").onclick = () => {
    rx = 0.45; ry = 0.65; scale = 1.0; camDist = 4.0;
    $("model-scale").value = "1.0"; $("model-scale-val").textContent = "1.00";
    $("cam-dist").value = "4.0"; $("cam-dist-val").textContent = "4.0";
};

document.querySelectorAll("#engine-switch .seg-btn").forEach((b) => b.onclick = () => {
    document.querySelectorAll("#engine-switch .seg-btn").forEach((x) => x.classList.remove("active"));
    b.classList.add("active");
    mode = b.dataset.mode;
    waiting = hasFrame = false;
    $("hud-calc-label").textContent = mode === "cloud" ? "Ядро C" : "Локально JS";
    if (mode === "local") $("hud-rtt").textContent = "-";
});

document.querySelectorAll("#proj-switch .seg-btn").forEach((b) => b.onclick = () => {
    document.querySelectorAll("#proj-switch .seg-btn").forEach((x) => x.classList.remove("active"));
    b.classList.add("active");
    projMode = +b.dataset.proj;
});

$("bench-btn").onclick = () => {
    $("bench-btn").disabled = true;
    $("bench-res").textContent = "Замер...";
    const t0 = performance.now();
    for (let i = 0; i < 200; i++) calcLocal(0.45 + i * 0.005, 0.65 + i * 0.012);
    jsBenchMs = performance.now() - t0;
    ws.send(JSON.stringify({ type: "benchmark", frames: 200, scale, cam_dist: camDist, proj_mode: projMode, width: w, height: h }));
};

function loop() {
    if (autoRotate && !dragging) { ry += 0.012; rx += 0.005; }
    $("hud-angles").textContent = `${Math.round((rx * 180 / Math.PI) % 360)}° / ${Math.round((ry * 180 / Math.PI) % 360)}°`;

    if (mode === "cloud") {
        if (hasFrame) { hasFrame = false; draw(latestCoords); tickFps(); }
        const now = performance.now();
        if (ws && ws.readyState === 1 && (!waiting || now - lastSend > 500)) {
            waiting = true; lastSend = now;
            reqView.setFloat64(0, now, true);
            [rx, ry, 0, scale, camDist, projMode, w, h].forEach((v, i) => reqView.setFloat32(8 + i * 4, v, true));
            ws.send(reqBuf);
        }
    } else {
        const res = calcLocal();
        if (res) {
            $("hud-calc").textContent = res.dt.toFixed(3) + " мс";
            showMvp(res.mvp);
            draw(res.coords);
            tickFps();
        }
    }
    requestAnimationFrame(loop);
}
requestAnimationFrame(loop);