<p align="center">
  <a href="https://orbit.ruban.sh/"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/film-dark.webp"><img src="docs/film-light.webp" width="100%" alt="A glowing disk of gas circles a black hole. Arcs of light bend over the top of the hole and under it."></picture></a>
</p>

<h1 align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg"><img src="docs/logo-light.svg" width="220" alt="Orbit"></picture></h1>

<p align="center">12 seconds of a black hole, rendered in Blender by an AI agent.</p>

<p align="center"><a href="https://orbit.ruban.sh/"><b>Watch it with sound</b></a> &nbsp;&nbsp;&nbsp; <a href="https://orbit.ruban.sh/lab/"><b>Fall into it</b></a></p>

<br>

## Why I made it

I wanted to see how good AI agents have become at controlling 3D software. So I gave one my favorite shot from *Interstellar*.

The agent was Astra, a frontier model from OpenAI. I described the shot, looked at the previews and sent them back when the light looked wrong. Astra read the research, wrote the renderer, built the scene in Blender and wrote the code for the music. The film was finished about 18 hours after my first message.

## One disk, two arcs

<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/disk-dark.webp"><img src="docs/disk-light.webp" width="100%" alt="Left: a flat disk around a black hole without gravity. Right: the same disk with gravity. Its far side now appears above the hole and under it."></picture>
</p>

Both pictures show the same flat disk of gas. On the left, light travels in straight lines, as it does in Blender. On the right, gravity bends the light, and the far side of the disk appears over the hole and under it.

To bend the light, Astra wrote a new renderer in C++ that runs inside Blender. It uses the physics from [the paper](https://arxiv.org/abs/1502.03808) that the *Interstellar* team wrote with Kip Thorne. It starts at the camera and follows each path of light backward, until the path reaches the stars or falls into the hole.

The [paths of light](https://arxiv.org/abs/1910.12881) and the [speed of the gas](https://arxiv.org/abs/2209.03579) come from published equations. The colors and the swirls in the gas are my choice. The brightness starts from [a 1974 paper](https://doi.org/10.1086/152990), and I changed it until it looked right.

I also changed the physics on purpose. A siren sounds higher when it comes toward you and lower when it moves away. Light has the same Doppler effect, so the side of the disk that comes toward you should look much brighter than the other side. I kept about 5% of that, so that you can see both sides clearly. The *Interstellar* team left it out.

## 14 hours for 12 seconds

One frame in 4K needs about 119 million paths of light. The film has 360 frames, so the Mac on my desk traced 42.7 billion paths. That took 14 hours and 39 minutes.

The *Interstellar* team spent hundreds of hours on their black hole, but they had minutes of footage to make, for IMAX screens. I had 12 seconds.

## The lab

These four experiments run live in your browser, with a simpler black hole that does not spin.

<p align="center">
  <a href="https://orbit.ruban.sh/lab/#light"><img src="docs/lab-light.webp" width="49%" alt="Can light go around a black hole?"></a>
  <a href="https://orbit.ruban.sh/lab/#gravity"><img src="docs/lab-gravity.webp" width="49%" alt="What if you switch off gravity?"></a>
  <a href="https://orbit.ruban.sh/lab/#time"><img src="docs/lab-time.webp" width="49%" alt="Can gravity slow down time?"></a>
  <a href="https://orbit.ruban.sh/lab/#fall"><img src="docs/lab-fall.webp" width="49%" alt="What if you fall in?"></a>
</p>

## Render a frame

You need a Mac with an Apple chip, [Blender 5.3](https://www.blender.org/download/) and the Apple command line tools.

```sh
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \
  -P renderer/scene.py \
  --python-expr "import bpy; bpy.context.scene.render.resolution_percentage = 25" \
  -o "$PWD/frame_" -f 1
```

This draws frame 1 at a quarter of the 4K size. It took 11 seconds on my Mac. The film has frames 1 to 360. Change 25 to 100 for 4K.

The code for the film and the music is in [`renderer`](renderer). The website is in [`site`](site).

## License

The code has the [MIT license](LICENSE). The film, the pictures and the music are not part of it, so please ask me before you use them. The Newsreader font has [its own license](site/media/fonts/OFL.txt).

Orbit is a fan project. It has no connection to *Interstellar* or the people who made it.
