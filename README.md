<a href="https://orbit.ruban.sh/"><img src="docs/orbit.webp" width="100%" alt="A glowing disk of gas circles a black hole. Arcs of light bend over the top of the hole and under it."></a>

# Orbit

A 12-second film of a black hole, made in Blender with an AI agent.

[Watch it with sound](https://orbit.ruban.sh/), or [enter the lab](https://orbit.ruban.sh/lab/) to bend light and fall in.

## Why I made it

I wanted to find out how good AI agents are at controlling 3D software such as Blender. So I picked a hard test: my favorite shot from Interstellar, the black hole.

The agent was Astra. I described what I wanted, looked at the previews and asked for changes. Astra read the research, wrote the renderer (the program that draws the picture), built the scene in Blender and wrote the code for the music. The finished film came out about 18 hours after my first message.

## How it works

Blender draws light in straight lines. Near a black hole, light bends. So Astra wrote a new renderer in C++ that runs inside Blender.

We started with [the paper](https://arxiv.org/abs/1502.03808) that the Interstellar team wrote with the physicist Kip Thorne. It explains how they drew their black hole. My film uses the same equations for the space around a spinning black hole, but the code is new and much smaller.

The renderer follows light backward, from the camera into the scene. It moves in small steps. At each step, it calculates how much gravity bends the path. If the path goes through gas, it adds the light of the gas. In the end, the path escapes to the stars or falls into the hole.

The gas is one flat disk. Light from the far side of the disk bends over the hole and under it. That is why you see two arcs.

### What is real, and what I chose

The film follows the equations for these parts:

- The path of the light
- The speed of the gas
- The light that gravity makes dimmer and redder
- The time that light needs to reach the camera

I chose these parts for the picture:

- One side of the disk moves toward you. In reality, that side looks much brighter, and the other side looks very dark. I kept only about 5% of this effect, so you can see both sides. The Interstellar team left it out of their film.
- The gas has the color of a warm flame. Real gas near a black hole is usually far hotter.
- The swirls in the gas are patterns. They are not a simulation of how gas flows.

## Why 12 seconds took more than 14 hours

| Light paths | 42.7 billion |
| --- | --- |
| Frames in 4K | 360 |
| Average time for one frame | 2 minutes 26 seconds |
| Time to render | 14 hours 39 minutes |

Each frame has 8.3 million pixels, and one light path for each pixel is not enough. Near the thin ring, two paths in the same pixel can end in very different places. There, the renderer follows up to 387 paths for one pixel. It all ran on the Mac on my desk, which also had other renders to do at the time.

The Interstellar team had a much bigger job. Their paper says that one IMAX image has 23 million pixels. One image usually took from 30 minutes to several hours on 10 processor cores, and the film needed many thousands of images. They used several hundred servers at a time. I needed 360 images, on a computer that is more than 10 years newer.

## The lab

The lab has four small experiments. They run live in your browser, with a simpler black hole that does not spin.

<table>
<tr>
<td width="50%"><a href="https://orbit.ruban.sh/lab/#light"><img src="docs/lab-light.jpg" alt="A beam of light circles the black hole"></a><br><b>Bend light.</b> Can light go around a black hole?</td>
<td width="50%"><a href="https://orbit.ruban.sh/lab/#gravity"><img src="docs/lab-gravity.jpg" alt="With less gravity, the two arcs close"></a><br><b>No gravity.</b> Turn gravity down, and the arcs close.</td>
</tr>
<tr>
<td width="50%"><a href="https://orbit.ruban.sh/lab/#time"><img src="docs/lab-time.jpg" alt="A red clock near the black hole runs slowly"></a><br><b>Slow time.</b> Move a clock close to the hole.</td>
<td width="50%"><a href="https://orbit.ruban.sh/lab/#fall"><img src="docs/lab-fall.jpg" alt="The view on the way into the black hole"></a><br><b>Fall in.</b> Pass the point of no return.</td>
</tr>
</table>

## Use the code

`site` contains the website. It is plain HTML, CSS and JavaScript. `renderer` contains the code that drew the film and made the music.

To draw a frame of the film, you need a Mac with an Apple chip, [Blender 5.3](https://www.blender.org/download/) and the Apple command line tools. Run this command in the `orbit` folder:

```sh
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \
  -P renderer/scene.py \
  --python-expr "import bpy; bpy.context.scene.render.resolution_percentage = 25" \
  -o "$PWD/frame_" -f 1
```

This draws frame 1 in a small size. It took 11 seconds on my Mac. For another frame, change the last number to any number from 1 to 360. For full 4K, change 25 to 100.

## Research

- James, von Tunzelmann, Franklin and Thorne, [Gravitational lensing by spinning black holes in astrophysics, and in the movie Interstellar](https://arxiv.org/abs/1502.03808)
- Page and Thorne, [Disk-accretion onto a black hole](https://doi.org/10.1086/152990), for the brightness of the disk
- Gralla and Lupsasca, [Null geodesics of the Kerr exterior](https://arxiv.org/abs/1910.12881), for the paths of light
- Mummery and Balbus, [Inspirals from the innermost stable circular orbit of Kerr black holes](https://arxiv.org/abs/2209.03579), for the gas that falls in

## License

The code uses the [MIT license](LICENSE), so you can use it in your own work. The license does not cover the film, the pictures or the music. Please ask me before you use those. The Newsreader font has [its own license](site/media/fonts/OFL.txt).

Orbit is a fan project. It has no connection to Interstellar or the people who made it.
