"""Read only the Athlone slice of a NISAR GCOV file, without downloading 1.6 GB.

A browser that is signed in to NASA Earthdata fetches 1 MB blocks of the remote
file (HTTP range requests) and saves them as small hf_blocks_*.bin files. This
script feeds those blocks to h5py as a sparse file. When h5py touches a block we
don't have yet, it records it; the browser fetches those next. Repeat until done.

  python3 nisar_slice.py ingest ~/Downloads          # absorb hf_blocks_*.bin files
  python3 nisar_slice.py run <file-id> <date> <size>  # try to extract; prints NEED [...] or DONE
"""
import io, json, os, struct, sys, glob
from pathlib import Path
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from common import AOI, DATA
import nisar_flood as nf

BS = 1 << 20
BLOCKS = DATA / "nisar_blocks"


class SparseFile(io.RawIOBase):
    def __init__(self, fid, size):
        self.dir, self.size, self.pos, self.missing = BLOCKS / fid, size, 0, set()

    def readable(self): return True
    def seekable(self): return True
    def tell(self): return self.pos

    def seek(self, off, whence=0):
        self.pos = off if whence == 0 else (self.pos + off if whence == 1 else self.size + off)
        return self.pos

    def _block(self, b):
        p = self.dir / f"{b}.bin"
        if p.exists():
            return p.read_bytes()
        self.missing.add(b)
        return bytes(min(BS, self.size - b * BS))

    def readinto(self, buf):
        n = min(len(buf), max(0, self.size - self.pos))
        out, got = memoryview(buf), 0
        while got < n:
            b, o = divmod(self.pos + got, BS)
            chunk = self._block(b)[o:o + n - got]
            out[got:got + len(chunk)] = chunk
            got += len(chunk)
        self.pos += n
        return n


class FakeFS:
    def __init__(self, f): self.f = f
    def open(self, *a, **k): return self.f


def ingest(folder):
    n = 0
    for p in sorted(glob.glob(os.path.join(os.path.expanduser(folder), "hf_blocks_*.bin"))):
        raw, off = Path(p).read_bytes(), 0
        while off < len(raw):  # one or more segments, each: u32 header length, JSON header, blocks
            (hl,) = struct.unpack("<I", raw[off:off + 4])
            hdr = json.loads(raw[off + 4:off + 4 + hl]); off += 4 + hl
            d = BLOCKS / hdr["fid"]; d.mkdir(parents=True, exist_ok=True)
            for b, ln in zip(hdr["blocks"], hdr["lens"]):
                (d / f"{b}.bin").write_bytes(raw[off:off + ln]); off += ln; n += 1
        os.remove(p)
    print(f"ingested {n} blocks")


def plan(f):
    """Work out every block the Athlone window needs (metadata + data chunks) in one go."""
    import h5py
    from pyproj import Transformer
    try:
        h = h5py.File(f, "r"); grp = h[nf.GRID]
        names = [p for p in ("HHHH", "VVVV", "HVHV", "VHVH") if p in grp]
        epsg = int(np.asarray(grp["projection"][()]).ravel()[0])
        x, y = grp["xCoordinates"][:], grp["yCoordinates"][:]
        if f.missing: return
        w, s, e, n = AOI["west"], AOI["south"], AOI["east"], AOI["north"]
        xs, ys = Transformer.from_crs(4326, epsg, always_xy=True).transform([w, e, w, e], [s, s, n, n])
        cols = np.flatnonzero((x >= min(xs) - 200) & (x <= max(xs) + 200))
        rows = np.flatnonzero((y >= min(ys) - 200) & (y <= max(ys) + 200))
        r0, r1, c0, c1 = rows.min(), rows.max() + 1, cols.min(), cols.max() + 1
        for nm in names:
            ds = grp[nm]; cr, cc = ds.chunks
            for rr in range(r0 // cr * cr, r1, cr):
                for c in range(c0 // cc * cc, c1, cc):
                    try:
                        info = ds.id.get_chunk_info_by_coord((rr, c))
                    except Exception:
                        continue
                    if info.byte_offset is None: continue
                    for b in range(info.byte_offset // BS, (info.byte_offset + info.size - 1) // BS + 1):
                        if not (f.dir / f"{b}.bin").exists(): f.missing.add(b)
    except Exception:
        pass


def run(fid, date, size):
    f = SparseFile(fid, int(size))
    plan(f)
    if f.missing:
        print("NEED " + json.dumps(sorted(f.missing))); return
    cell_lat, cell_lng = nf.make_grid([AOI["west"], AOI["south"], AOI["east"], AOI["north"]])
    try:
        res = nf.process_scene(FakeFS(f), {"url": fid, "name": fid, "date": date, "direction": ""},
                               [AOI["west"], AOI["south"], AOI["east"], AOI["north"]], cell_lat, cell_lng)
        err = None
    except Exception as ex:
        res, err = None, ex
    if f.missing:
        print("NEED " + json.dumps(sorted(f.missing))); return
    if err:
        print(f"ERROR {err}"); return
    import pandas as pd
    nf.CACHE.mkdir(exist_ok=True)
    pd.DataFrame(res, columns=["cell_id", "lat", "lng", "date", "water"]).to_csv(nf.CACHE / f"{date}.csv", index=False)
    import shutil; shutil.rmtree(f.dir, ignore_errors=True)  # keep only the small CSV
    print(f"DONE {date} {len(res)} cells, {sum(r[4] for r in res)} wet")


if __name__ == "__main__":
    {"ingest": lambda: ingest(sys.argv[2]), "run": lambda: run(*sys.argv[2:5])}[sys.argv[1]]()
