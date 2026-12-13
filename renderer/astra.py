"""Run this text in Blender on macOS to trace new frames with the included C++ source."""
import ctypes
import math
from pathlib import Path
import subprocess
import tempfile
import time

import bpy
from mathutils import Vector
import numpy as np


def compile_kernel():
    source = bpy.data.texts["kerr.cpp"].as_string()
    with tempfile.TemporaryDirectory(prefix="astra-") as folder:
        lib = Path(folder) / "kerr.dylib"
        subprocess.run(["/usr/bin/clang++", "-x", "c++", "-std=c++20", "-O3", "-ffast-math",
                        "-mcpu=native", "-dynamiclib", "-", "-o", str(lib)],
                       input=source, text=True, check=True)
        kernel = ctypes.CDLL(str(lib)).render
    kernel.argtypes = [ctypes.c_void_p] + [ctypes.c_int] * 7 + [ctypes.c_void_p]
    kernel.restype = ctypes.c_uint64
    return kernel


def camera_state(scene):
    # The camera looks at the origin. The native lens shift sets the framing.
    camera = scene.camera
    lens = camera.data
    local = scene.objects["Kerr"].matrix_world.inverted() @ camera.matrix_world
    eye = local.translation
    radius = eye.length
    az = math.atan2(eye.y, eye.x)
    el = math.asin(eye.z / radius)
    east = Vector((-math.sin(az), math.cos(az), 0))
    north = eye.normalized().cross(east)
    right = local.col[0].xyz
    roll = math.atan2(-right.dot(north), right.dot(east))
    width = radius * lens.sensor_width / lens.lens
    height = width * scene.render.resolution_y / scene.render.resolution_x
    dx = width * (math.cos(roll)*lens.shift_x + math.sin(roll)*lens.shift_y)
    dy = width * (math.cos(roll)*lens.shift_y - math.sin(roll)*lens.shift_x)
    return np.array([radius, el, roll, az, height, dx, dy, scene.objects["Kerr"]["Spin"]])


def shutter_samples(engine, graph, count):
    scene = graph.scene_eval
    current = scene.frame_current_final
    center = camera_state(scene)
    shutter = scene.render.motion_blur_shutter
    def state(t):
        frame = math.floor(t)
        engine.frame_set(frame, t - frame)
        return camera_state(graph.scene_eval)
    # Sample the same two neighboring poses on either side of the loop point.
    previous = state(1 + (current - 1.5) % 360)
    following = state(1 + (current - .5) % 360)
    velocity = following - previous
    state(current)
    # Fourth dimension of the pixel sampling pattern in kerr.cpp.
    t = np.arange(1, count // 2 + 1) * .45337608
    t = (t - np.rint(t)) * shutter
    offsets = np.r_[0., np.column_stack((t, -t)).ravel()]
    poses = center + velocity * offsets[:, None]
    phase = ((current-1) % 360 + offsets) / 360 + .05
    return np.column_stack((poses, phase))


class AstraKerr(bpy.types.RenderEngine):
    bl_idname = "ASTRA_KERR"
    bl_label = "Astra | Kerr"
    bl_use_preview = False
    kernel = None
    capture = None

    def render(self, depsgraph):
        scene = depsgraph.scene_eval
        render = scene.render
        width = render.resolution_x * render.resolution_percentage // 100
        height = render.resolution_y * render.resolution_percentage // 100
        samples = scene["Ray samples"] | 1
        ring = max(samples, scene["Ring samples"] | 1)
        poses = shutter_samples(self, depsgraph, ring)
        pixels = np.empty((height, width, 4), dtype=np.float32)
        if AstraKerr.kernel is None:
            self.update_stats("Astra", "Compiling the local ray tracer")
            AstraKerr.kernel = compile_kernel()
        self.update_stats("Astra", "Tracing the disk and the celestial sphere")
        start = time.monotonic()
        field_size = 16384 if width >= 3840 else 12288
        paths = AstraKerr.kernel(pixels.ctypes.data, width, height, render.threads, field_size,
                                 scene["Volume samples"], samples, ring, poses.ctypes.data)
        if not np.isfinite(pixels).all():
            raise ValueError("The ray tracer returned a nonfinite pixel.")
        print(f"Astra | {scene.frame_current} | {width} x {height} | "
              f"{time.monotonic() - start:.2f} s | peak {pixels.max():.3f} | rays {paths}", flush=True)
        if AstraKerr.capture:
            AstraKerr.capture(pixels)
        result = self.begin_result(0, 0, width, height)
        result.layers[0].passes["Combined"].rect.foreach_set(pixels.ravel())
        self.end_result(result)


def activate(scene):
    registered = bpy.types.RenderEngine.bl_rna_get_subclass_py(AstraKerr.bl_idname)
    if registered is None:
        bpy.utils.register_class(AstraKerr)
    else:
        registered.kernel = None
    scene.render.engine = AstraKerr.bl_idname
    group = scene.compositor_effects[0].node_group
    plate = next((n for n in group.nodes if n.type == 'IMAGE'), None)
    if plate:
        live = group.nodes.new("CompositorNodeRLayers")
        live.label = "Traced light"
        live.location = plate.location
        group.links.new(live.outputs["Image"], plate.outputs["Image"].links[0].to_socket)
        group.nodes.remove(plate)


if __name__ == "__main__":
    activate(bpy.context.scene)
