import math
import os

class MeshData:
    def __init__(self, name, vertices, edges):
        self.name = name
        self.vertices = vertices
        self.edges = edges
        self.v_count = len(vertices)//3
        self.edge_count = len(edges)//2

class MeshRepo:
    def __init__(self, data_dir):
        self.data_dir = data_dir
        os.makedirs(self.data_dir, exist_ok=True)

        self._ensure_sample_obj()
        self.models = {}
        self._load_all_models()
        
    def _ensure_sample_obj(self):
        cube_path = os.path.join(self.data_dir, "cube_sample.obj")
        if os.path.exists(cube_path):
            return
        
        cube_obj = (
            "v -1.0 -1.0  1.0\n"
            "v  1.0 -1.0  1.0\n"
            "v  1.0  1.0  1.0\n"
            "v -1.0  1.0  1.0\n"
            "v -1.0 -1.0 -1.0\n"
            "v  1.0 -1.0 -1.0\n"
            "v  1.0  1.0 -1.0\n"
            "v -1.0  1.0 -1.0\n"
            "f 1 2 3 4\n"
            "f 5 8 7 6\n"
            "f 1 5 6 2\n"
            "f 2 6 7 3\n"
            "f 3 7 8 4\n"
            "f 5 1 4 8\n"
        )

        with open(cube_path, "w", encoding="utf-8") as f:
            f.write(cube_obj)

    def parse_obj(self, filename, name):
        verts = list()
        edges = set()

        with open(filename, "r", encoding="utf-8", errors="ignore") as f:
            for line in f:
                line = line.strip()
                if not line or line[0] == "#":
                    continue

                parts = line.split()
                pref = parts[0]

                if pref == "v" and len(parts) >= 4:
                    verts.append((float(parts[1]), float(parts[2]), float(parts[3])))

                elif pref == "f" and len(parts) >= 4:
                    poly = []
                    for part in parts[1:]:
                        idx = int(part.split("/")[0])
                        idx = idx-1 if idx > 0 else len(verts)+idx

                        if 0 <= idx < len(verts):
                            poly.append(idx)

                    n = len(poly)
                    for i in range(n):
                        u, v = poly[i], poly[(i+1)%n]
                        if u != v:
                            edges.add((min(u, v), max(u, v)))
        
        flat_v = self._normalize_and_center(verts)
        flat_e = list()

        for u, v in sorted(edges):
            flat_e.extend([u, v])

        return MeshData(name, flat_v, flat_e)

    @staticmethod
    def _normalize_and_center(verts):
        if not verts:
            return []

        xs = [v[0] for v in verts]
        ys = [v[1] for v in verts]
        zs = [v[2] for v in verts]

        cx = (min(xs)+max(xs))*0.5
        cy = (min(ys)+max(ys))*0.5
        cz = (min(zs)+max(zs))*0.5

        span = max(max(xs)-min(xs), max(ys)-min(ys), max(zs)-min(zs))
        scale = 2.4/span if span > 1e-6 else 1.0

        flat = []
        for x, y, z in verts:
            flat.extend([
                round((x-cx)*scale, 5),
                round((y-cy)*scale, 5),
                round((z-cz)*scale, 5)
            ])
        return flat

    @staticmethod
    def generate_torus(name, us, vs, R = 1.1, r = 0.45):
        verts = []
        edges = []

        for i in range(us):
            u = (2.0*math.pi*i)/us
            cosu, sinu = math.cos(u), math.sin(u)
            for j in range(vs):
                v = (2.0*math.pi*j)/vs
                cosv, sinv = math.cos(v), math.sin(v)

                x = (R+r*cosv)*cosu
                y = r*sinv
                z = (R+r*cosv)*sinu

                verts.extend([round(x, 5), round(y, 5), round(z, 5)])

                curr = i*vs+j
                nextu = ((i+1)%us)*vs+j
                nextv = i*vs+((j+1)%vs)
                edges.extend([curr, nextu, curr, nextv])
        
        return MeshData(name, verts, edges)

    @staticmethod
    def generate_sphere(name, rings, sectors, radius = 1.3):
        verts = []
        edges = []

        for i in range(rings):
            phi = math.pi * i/(rings-1)
            sin_p = math.sin(phi)
            cos_p = math.cos(phi)

            for j in range(sectors):
                theta = (2.0*math.pi*j)/sectors
                x = radius*sin_p*math.cos(theta)
                y = radius*cos_p
                z = radius*sin_p*math.sin(theta)

                verts.extend([round(x, 4), round(y, 4), round(z, 4)])

                curr = i * sectors + j
                if 0 < i < rings - 1:
                    next_j = i*sectors+((j+1)%sectors)
                    edges.extend([curr, next_j])
                if i + 1 < rings:
                    next_i = (i+1)*sectors+j
                    edges.extend([curr, next_i])

        return MeshData(name, verts, edges)
    
    def _load_all_models(self):
        for fname in sorted(os.listdir(self.data_dir)):
            if fname.lower().endswith(".obj"):
                key = os.path.splitext(fname)[0]
                full_path = os.path.join(self.data_dir, fname)
                self.models[key] = self.parse_obj(full_path, f"OBJ: {fname}")

        self.models["torus_sample"] = self.generate_torus("ТОР 800 ВЕРШИН", 40, 20)
        self.models["stress_heavy"] = self.generate_torus("ТОР 8000 ВЕРШИН", 100, 80)
        self.models["sphere_30k"] = self.generate_sphere("СФЕРА 30000 ВЕРШИН", 150, 200)
        self.models["torus_50k"] = self.generate_torus("ТОР 50000 ВЕРШИН", 250, 200)  

    def get_model(self, key):
        return self.models.get(key, next(iter(self.models.values())))
    
    def list_models_info(self):
        return [
            {
                "id" : key,
                "name" : mesh.name,
                "vertices" : mesh.v_count,
                "edges" : mesh.edge_count
            }
            for key, mesh in self.models.items()
        ]

if __name__ == "__main__":
    base = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    repo = MeshRepo(os.path.join(base, "data"))
    print("[ТЕСТ ПАРСЕРА] загружено моделей: ", len(repo.models))
    for info in repo.list_models_info():
        print(f"  {info['id']:14s} {info['name']:20s} вершин: {info['vertices']}, ребер: {info['edges']}")