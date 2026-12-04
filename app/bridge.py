import os
import platform
import time
import subprocess
import ctypes


class CMathEngine:
    def __init__(self):
        self.base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        self.core_dir = os.path.join(self.base_dir, "core_c")
        self.c_source = os.path.join(self.core_dir, "math.c")

        is_windows = platform.system() == "Windows"
        if is_windows:
            lib_name = "math.dll"
        else:
            lib_name = "math.so"
        self.lib_path = os.path.join(self.core_dir, lib_name)

        self._ensure_compiled(is_windows)
        self.lib = ctypes.CDLL(self.lib_path)
        self._configure_signatures()

        self._n_verts = 0
        self._in_buf = None
        self._out_buf = None
        self._mvp_buf = (ctypes.c_float*16)()

    def _ensure_compiled(self, is_windows):
        compiled = os.path.exists(self.lib_path)
        if compiled and os.path.exists(self.c_source):
            if os.path.getmtime(self.c_source) > os.path.getmtime(self.lib_path):
                compiled = False

        if not compiled:
            print(f"Компиляция ядра {self.c_source} -> {self.lib_path}")
            if is_windows:
                cmd = ["gcc", "-O3", "-shared", "-o", self.lib_path, self.c_source, "-lm"]
            else:
                cmd = ["gcc", "-O3", "-shared", "-fPIC", "-o", self.lib_path, self.c_source, "-lm"]

            res = subprocess.run(cmd, capture_output=True, text=True)
            if res.returncode != 0:
                raise RuntimeError(f"Ошибка компиляции ядра:\n{res.stderr}")
            print("Библиотека успешно скомпилирована")

    def _configure_signatures(self):
        float_ptr = ctypes.POINTER(ctypes.c_float)
        self.lib.compute_frame.argtypes = [
            float_ptr,
            ctypes.c_int,
            ctypes.c_float,
            ctypes.c_float,
            ctypes.c_float,
            ctypes.c_float,
            ctypes.c_float,
            ctypes.c_int,
            ctypes.c_float,
            ctypes.c_float,
            float_ptr,
            float_ptr
        ]
        self.lib.compute_frame.restype = None

    def load_vertices_to_buf(self, verts: list[float]):
        v_count = len(verts)//3
        floatarr3d = ctypes.c_float*(v_count*3)
        floatarr2d = ctypes.c_float*(v_count*2)

        self._in_buf = floatarr3d(*verts)
        self._out_buf = floatarr2d()
        self._n_verts = v_count

    def compute_projection(
        self,
        angle_x,
        angle_y,
        angle_z,
        scale = 1.0,
        cam_distance = 4.0,
        projection_mode = 0,
        width = 1280.0,
        height = 720.0
    ):
        if self._in_buf is None or self._n_verts == 0:
            return b"", b"", 0.0

        start = time.perf_counter()

        self.lib.compute_frame(
            self._in_buf,
            self._n_verts,
            ctypes.c_float(angle_x),
            ctypes.c_float(angle_y),
            ctypes.c_float(angle_z),
            ctypes.c_float(scale),
            ctypes.c_float(cam_distance),
            ctypes.c_int(projection_mode),
            ctypes.c_float(width),
            ctypes.c_float(height),
            self._out_buf,
            self._mvp_buf
        )

        timems = (time.perf_counter() - start)*1000.0

        return bytes(self._mvp_buf), bytes(self._out_buf), timems

    def run_benchmark(
        self,
        frames=200,
        scale=1.0,
        cam_distance=4.0,
        projection_mode=0,
        width=1280.0,
        height=720.0
    ):
        if self._in_buf is None or self._n_verts == 0:
            return 0.0

        start = time.perf_counter()
        for i in range(frames):
            self.lib.compute_frame(
                self._in_buf,
                self._n_verts,
                ctypes.c_float(0.45 + i*0.005),
                ctypes.c_float(0.65 + i*0.012),
                ctypes.c_float(0.0),
                ctypes.c_float(scale),
                ctypes.c_float(cam_distance),
                ctypes.c_int(projection_mode),
                ctypes.c_float(width),
                ctypes.c_float(height),
                self._out_buf,
                self._mvp_buf
            )
        return (time.perf_counter() - start)*1000.0

if __name__ == "__main__":
    engine = CMathEngine()

    test = [float(i%10)*0.1 for i in range(30000)]
    engine.load_vertices_to_buf(test)

    coords, mvp, ms = engine.compute_projection(0.5, 1.2, 0.0)
    print(f"[ТЕСТ] просчитано вершин: {len(coords)//2}")
    print(f"[СКОРОСТЬ ЯДРА] время расчета кадра: {ms} мс")
    print(f"[ИТОГОВАЯ МАТРИЦА 4 НА 4]")
    for r in mvp:
        print(" ", r)
