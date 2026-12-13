"""Orbit | a twelve-second cue for the moving camera. All oscillators run in a loop."""
from pathlib import Path
import wave
import numpy as np

rate = 48000
duration = 12
n = duration * rate
t = np.arange(n) / rate
freq = np.fft.rfftfreq(n, 1 / rate)
rng = np.random.default_rng(9331)
tau = 2 * np.pi
output = np.zeros((2, n))
hall = np.zeros_like(output)

def note(midi):
    return 440 * 2 ** ((midi - 69) / 12)

def unit(x):
    return x / np.sqrt(np.mean(x*x))

def noise():
    return rng.normal(size=n)

def distance(peak):
    return (t - peak + 6) % duration - 6

def swell(peak, start, fade):
    x = distance(peak)
    u = np.clip(x / np.where(x < 0, start, fade), -1, 1)
    return .5 + .5*np.cos(np.pi*u)

def mix(x, level, pan=0, send=.5):
    p = np.pi*(pan+1)*.25
    voice = x * np.array([np.cos(p),np.sin(p)])[:,None] * level
    output[:] += voice
    hall[:] += send * voice

def tone(hz, depth=0, cycle=1):
    phase = round(hz*duration)/duration*t
    return np.sin(tau*phase + depth*np.sin(cycle*tau*t/duration))

def band(x, low, high):
    lo=1-np.exp(-(freq/low)**4) if low else 1
    return np.fft.irfft(np.fft.rfft(x)*lo*np.exp(-(freq/high)**2))

# Slow octave pressure. Retain harmonics above the range of a small speaker.
d = note(26)
passing = swell(1.62,2.4,3.9)
returning = swell(8.28,3.7,2.7)
bass = tone(d,.20) + .42*tone(2*d,.26,2) + .17*tone(3*d,.07,3) + .11*tone(4*d,.2)
mix(np.tanh(bass*1.2)*(.19+.46*passing+.26*returning), .218, send=.15)
mix(unit(band(noise(),30,78))*(.15+.86*passing+.73*returning),.032,send=.17)

# A soft, resonating membrane at the point of closest approach.
for at, power in [(1.64,1.18),(8.24,.61)]:
    a=(t-at)%duration
    click=(1-np.exp(-a/.019))*np.exp(-a/.64)
    skin=sum(w*np.sin(tau*(f*a+1.98*r*(1-np.exp(-a/.049))))*np.exp(-a/dec)
             for f,w,r,dec in [(d,1,1,2.8),(d*2,.6,1.5,1.2),(d*2.94,.27,1.72,1.3),(d*4.2,.12,2,.83)])
    mix(click*skin,.38*power,send=.68)
    mix(click*unit(band(noise(),80,530)),.043*power,send=1)

# Bowed ensembles. Give each overtone its own spread, like players in a section.
def strings(midi, width, color):
    f=note(midi)
    amp=np.zeros_like(freq)
    for i in range(1,min(80,int(7600/f))):
        center = f*i*(1+1.9e-6*i*i)
        spread = .13+width*center
        lo,hi=np.searchsorted(freq,[center-5*spread,center+5*spread])
        body=1+.9*np.exp(-((center-445)/124)**2)+.55*np.exp(-((center-1120)/320)**2)
        weight=body*i**(-color)*np.exp(-center/3100)
        amp[lo:hi]+=weight*np.exp(-.5*((freq[lo:hi]-center)/spread)**2)/np.sqrt(spread)
    return unit(np.fft.irfft(amp*np.exp(1j*rng.uniform(0,tau,len(amp)))))

def section(midi, peak, start, fade, level, pan, color=1.05):
    env=swell(peak,start,fade)
    for side in [-1,1]:
        s=strings(midi,.0049, color)
        mix(s*env,level*.53,pan+side*.22,.93)

section(38,1.73,3.85,4.7,.096,.14,1.12)
section(45,1.93,3.9,4.76,.076,-.23,1.21)
section(50,3.05,4.50,5.65,.077,.05,1.04)
section(57,2.5,4.0,3.65,.062,-.34)
section(64,1.37,4.18,2.9,.055,.35,1.32)
section(65,3.39,2.68,3.75,.051,.25,1.21)
section(46,5.40,2.57,3.68,.094,.15,1.12)
section(60,5.35,2.8,3.28,.054,-.28)
section(69,5.27,3.44,4.51,.046,-.25,1.24)
section(43,8.16,3.6,3.56,.079,-.22)
section(50,8.48,3.30,4.27,.068,.28)
section(58,8.09,2.43,2.80,.051,.14)
section(65,8.03,3.65,3.26,.044,.44,1.19)
section(57,10.58,2.94,4.24,.05,-.31,1.11)
section(62,10.9,3.65,3.36,.047,-.08)
section(76,10.87,2.83,3.15,.016,.31,1.42)

# A few high overtones with a felt attack and a long, detuned release.
for at, midi, level, pan in [(11.76,69,.069,-.21),(1.67,76,.043,.38),(4.25,74,.072,-.27),(7.61,81,.052,.28),(9.19,77,.026,-.4)]:
    a=(t-at)%duration
    h=note(midi)
    env=(1-np.exp(-a/.009))*np.exp(-a/1.76)*np.minimum(1,(duration-a)*2)
    modes=sum(v*np.sin(tau*h*r*a)*np.exp(-a/decay)
              for r,v,decay in [(1.,1.,5),(.999,.48,3.7),(2.0007,.45,1.7),(3.007,.30,.63),(4.016,.14,.31),(5.38,.042,.24)])
    mix(env*modes,level,pan,1.5)


# Let individual bowed notes move against the ensemble.
def bow(midi, peak, rise, tail, level, pan):
    hz=note(midi)
    a=distance(peak)
    env=swell(peak,rise,tail)
    vibrato=tau*4.84*a+.8*np.sin(2.7*a)
    phase=tau*hz*a+.49*np.sin(3.08*a)+.155*env*np.sin(vibrato)
    wave=np.zeros(n)
    for i, weight in enumerate([1.,.56,.34,.26,.17,.104,.069,.045,.025,.018,.015],1):
        wave+=weight*(.24+.76*env**(.31*i))*np.sin(i*phase+.5*np.cos(.39*i*a)+i**2*.044)
    mix((wave+.026*unit(band(noise(),620,3400)))*env*(1+.034*np.cos(vibrato)), level, pan, .95)

bow(57,1.65,2.4,2.67,.041,-.21)
bow(65,3.33,1.17,2.35,.029,.12)
bow(64,5.19,1.35,2.41,.026,.21)
bow(62,7.93,2.56,2.78,.035,-.16)
bow(69,9.85,1.97,2.83,.016,.28)

# The broad spectrum rises toward the close pass, then falls away.
for side in (-1,1):
    wind=noise()
    for i,centroid in enumerate((128.,260.,510.,1010.,2020.,4120.)):
        arrival=1.59+side*.114+i*.024
        env=swell(arrival,2.16-.33*i,.74+.04*i)
        color=unit(band(wind,centroid*.68,centroid*1.39))
        mix(color*env,.019*.66**i,.85*side,.46)

# The slight change in air follows the camera, independent of the sub-bass.
for side in [-1,1]:
    air=unit(band(noise(),110,740))+.18*unit(band(noise(),620,3150))
    mix(air*(.12+.81*swell(1.47+.22*side,2.4,2.85)+.57*swell(8.3-.27*side,3.53,1.8)),.017,side*.74,.86)

# Circular convolution keeps the reverb tail alive at the start of the shot.
for ch in (0,1):
    impulse=np.zeros(n)
    dt=np.maximum(0,t-.043)
    attack=(1-np.exp(-dt/.037))
    for lo, hi, decay, gain in [(95,460,1.24,.166),(420,1880,.96,.259),(1640,6800,.61,.31)]:
        ir=unit(band(noise(),lo,hi))*np.exp(-dt/decay)*attack
        impulse+=gain*ir/np.linalg.norm(ir)
    wet=.89*hall[ch]+.30*hall[1-ch]
    output[ch]+=.46*np.fft.irfft(np.fft.rfft(wet)*np.fft.rfft(impulse))
    for delay, gain in [(29,.089),(47,.076),(71,.059),(97,.041)]:
        output[ch]+=gain*np.roll(wet,int((delay+3.7*ch)*rate/1000))
    output[ch]=band(output[ch],23,13500)

# Center the deep bass for mono playback.
side=band((output[0]-output[1])*.5,134,16000)
mid=output.mean(axis=0)
output=np.stack((mid+side,mid-side))
output=np.tanh(output*.96)
output*=.82/abs(output).max()
# Start on a zero crossing within half a video frame of the first pose.
k=np.arange(-800,801)
error=(np.abs(output[:,k])+np.abs(output[:,k-1])+1.2*np.abs(output[:,k]-output[:,k-1])).sum(axis=0)
signal=np.roll(output,-k[error.argmin()],axis=1).T
pcm=np.ascontiguousarray(np.rint(signal * (2**23)),dtype='<i4')
packed=pcm.view(np.uint8).reshape(-1,4)[:,:3].tobytes()
with wave.open(str(Path(__file__).with_name('Orbit.wav')),'wb') as track:
    track.setnchannels(2)
    track.setsampwidth(3)
    track.setframerate(rate)
    track.writeframes(packed)
