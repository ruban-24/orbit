// Backward ray tracer for the Blender camera. G = c = M = 1.
#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <thread>
#include <vector>
using namespace std;
using RGB = float __attribute__((ext_vector_type(3)));
using V4 = double __attribute__((ext_vector_type(4)));
using Data = float __attribute__((ext_vector_type(4)));
constexpr double pi = 3.14159265358979323846, tau = 2*pi;

static void rows(int height, int threads, auto work) {
    atomic<int> next{0};
    vector<thread> pool;
    for(int t=0; t<threads; ++t) pool.emplace_back([&] {
        for(int y; (y=next.fetch_add(1))<height;) work(y);
    });
    for(auto &t:pool) t.join();
}

static float sat(float x) { return clamp(x,0.f,1.f); }
static float smooth(float a,float b,float x) {
    float t=sat((x-a)/(b-a));
    return t*t*(3-2*t);
}
static uint32_t hash32(uint32_t a) {
    a ^= a >> 16; a *= 0x7feb352du;
    a ^= a >> 15; a *= 0x846ca68bu;
    return a ^ (a>>16);
}
static float rand01(uint32_t seed) { return (hash32(seed)>>8)*(1.f/16777216); }
static float fade(float x) { return x*x*(3-2*x); }
static float noise(float x,float y,int period=0) {
    int ix=floorf(x),iy=floorf(y);
    float u=fade(x-ix),v=fade(y-iy);
    auto h=[&](int a,int b){
        if(period) a = (a%period+period)%period;
        return rand01(0xd8163841u*a+0xcb1ab31fu*b)*2-1;
    };
    float a=h(ix,iy),b=h(ix,iy+1);
    float lo=a+u*(h(ix+1,iy)-a),hi=b+u*(h(ix+1,iy+1)-b);
    return lo+v*(hi-lo);
}

// A periodic field in azimuth and log radius. Warp the turbulent cells before
// stretching them along the flow. The gas is sampled in its rotating frame.
static Data plasma(float az,float r) {
    auto n=[](float x, float y,int f,float g){return noise(x*f,y*g,f);};
    float x=az + 0.07f*r, y=r+5.6f;
    float bend=n(x,y,18,14)+.52f*n(x+.7f,y,63,34)+.32f*n(x,y,157,85);
    float arm=n(az-.52f*r,r,3,2)+.46f*n(az-.24f*r,r,8,4);
    float broad=n(az,y,6,7)+.48f*n(az,y,15,17)+.38f*arm;
    float braid=n(x+.09f,y,253,52)+.56f*n(x,y,809,107)+.36f*n(x,y,2135,211);
    float q=y+.02f*arm+.014f*bend+.007f*n(x,y,34,55)+.0029f*n(x,y,97,146)+.0062f*braid;
    x+=.003f*n(x,q,30,55);
    float curl=n(x,q,113,83)+.46f*n(x,q,521,155);
    x+=.0019f*curl+.00069f*braid;
    q+=.0037f*n(x,q+.008f*curl,311,261);
    float ridge=.7f*n(x,q,21,44)+.65f*n(x,q,46,98)+.54f*n(x,q,127,219)
               +.42f*n(x,q,275,497)+.31f*n(x,q,533,1053)+.23f*n(x,q,1140,1730);
    float eddy=.61f*n(x+.05f,q,151,36)+.55f*n(x,q,356,77)+.46f*n(x,q,784,167)
              +.34f*n(x,q,1695,369)+.26f*n(x,q,2348,811)+.17f*n(x,q,3650,1628);
    float line=n(x,q,9,63)+.67f*n(x,q,21,144)+.57f*n(x,q,37,384)+.36f*n(x,q,107,875);
    float twist=n(x+.24f,q,385,113)+.68f*n(x+.13f,q,1175,292)+.45f*n(x,q,2731,790);
    float thread=1-smooth(0,.31f,abs(.74f*ridge+twist-.3f*line));
    float filament=n(x,q+.0006f*curl,413,843)+.78f*n(x,q,1457,1656)
                   +.58f*n(x,q,3142,2937)+.44f*n(x,q,5349,4535);
    float ripple=n(x+.003f*curl,y+.004f*eddy,520,144)
                +.48f*n(x,q+.0015f*filament,1193,292)+.36f*n(x,q,3242,547);
    float heat=.39f*broad+.78f*ridge+.96f*eddy+.27f*line+.29f*braid+.32f*twist+.8f*(thread-.16f)
              +.56f*filament+.41f*ripple;
    float density=.57f*ridge+.63f*eddy+.33f*bend+.54f*broad+.3f*twist+.22f*ripple+.18f*filament;
    float height=.95f*bend+.48f*eddy+.21f*line+.32f*braid+.16f*twist+.21f*ripple;
    float wisp=n(x+.3f,q,14,57)+.65f*n(x+.4f,y,39,132)+.46f*eddy+.48f*broad+.44f*curl+.16f*filament;
    return {heat,density,height,wisp};
}

constexpr float rmin=2.5f,rmax=34.f;
struct Field {
    int w=0,h=0;
    using Half = _Float16 __attribute__((ext_vector_type(4)));
    vector<Half> pixels;
    // Neighboring rays march across the disk in arbitrary directions.
    // Store 8 x 8 tiles with one extra row and column for the filter.
    void build(int side,int threads) {
        if (w==side) return;
        w=side; h=side;
        pixels.resize(81*(w/8)*(h/8));
        rows(h/8,threads,[&](int ty){
            for(int dy=0;dy<=8;++dy) {
                int y=min(ty*8+dy,h-1);
                float r=logf(rmax/rmin)*y/(h-1)+logf(rmin/3.75f);
                for(int tx=0;tx<w/8;++tx) {
                    auto *p=&pixels[81*(ty*(w/8)+tx)+9*dy];
                    for(int dx=0;dx<=8;++dx) {
                        int x=tx*8+dx;
                        Data cell=plasma(x==w?0:float(x)/w,r);
                        p[dx]=__builtin_convertvector(cell,Half);
                    }
                }
            }
        });
    }
    Data get(float az,float r) const {
        float x=(az-floorf(az))*w, y=clamp(r/logf(rmax/rmin),0.f,1.f)*(h-1);
        int i=min(int(x),w-1),j=clamp(int(y),0,h-2);
        auto *p=&pixels[81*((j/8)*(w/8)+i/8)+9*(j%8)+i%8];
        auto f=[&](int k) {return __builtin_convertvector(p[k],Data);};
        Data a=f(0)+(x-i)*(f(1)-f(0));
        Data b=f(9)+(x-i)*(f(10)-f(9));
        return a+(y-j)*(b-a);
    }
};
static Field field;

struct Atmosphere {
    float grid[128][640];
    Atmosphere() {
        for(int y=0;y<128;y++) for(int x=0;x<640;x++) grid[y][x]=noise(x-128,y-64);
    }
    float operator()(float x,float y) const {
        int i=floorf(x),j=floorf(y);
        if(unsigned(i+128)>=639) return noise(x,y);
        float u=fade(x-i),v=fade(y-j);
        auto a=&grid[(j+64)&127][i+128],b=&grid[(j+65)&127][i+128];
        float lo=a[0]+u*(a[1]-a[0]),hi=b[0]+u*(b[1]-b[0]);
        return lo+v*(hi-lo);
    }
};
static const Atmosphere eddies;

// Integrate Planck radiance through the Wyman, Sloan and Shirley fits to
// the CIE 1931 color matching functions. Cache chromaticity in linear sRGB.
struct Thermal {
    RGB table[2401];
    Thermal() {
        for(int i=0;i<=2400;i++) {
            double X=0,Y=0,Z=0,T=max(900,10*i);
            for(int w=380;w<=780;w+=2) {
                auto bell=[&](double peak,double left,double right) {
                    double t=(w-peak)/(w<peak?left:right);
                    return exp(-.5*t*t);
                };
                double B=pow(560./w,5)/expm1(14387768.8/(w*T));
                X+=B*(.362*bell(442,16,26.7)+1.056*bell(599.8,37.9,31)-.065*bell(501.1,20.4,26.2));
                Y+=B*(.821*bell(568.8,46.9,40.5)+.286*bell(530.9,16.3,31.1));
                Z+=B*(1.217*bell(437,11.8,36)+.681*bell(459,26,13.8));
            }
            double R=3.24045*X-1.53714*Y-.49853*Z;
            double G=-.96927*X+1.87601*Y+.04156*Z;
            double B=.05564*X-.20403*Y+1.05723*Z;
            double m=max({R,G,B});
            table[i]=RGB{float(max(0.,R/m)),float(max(0.,G/m)),float(max(0.,B/m))};
        }
    }
    RGB operator()(float kelvin) const {
        float x=clamp(.1f*kelvin,0.f,2400.f);
        int i=min(2399,int(x));
        return table[i]+(table[i+1]-table[i])*(x-i);
    }
};
static const Thermal thermal;

// Stationary equatorial flow. Tabulate the Page-Thorne thin disk flux up
// to one overall constant. Inside the ISCO the plunging gas conserves the
// specific energy and angular momentum of the last stable circular orbit.
struct Orbits {
    static constexpr int count=16384;
    Data velocity[count+1], material[count+1];
    float start, scale;
    double isco;
    void build(double a) {
        double z1=1+cbrt(1-a*a)*(cbrt(1+a)+cbrt(1-a)),z2=sqrt(3*a*a+z1*z1);
        isco=3+z2-sqrt((3-z1)*(3+z1+2*z2));
        start=1+sqrt(1-a*a)+.055;
        scale=count/(33.-start);
        auto circular=[&](double r) {
            double x=sqrt(r),v=r*x,k=1/sqrt(1-3/r+2*a/v);
            return V4{(1-2/r+a/v)*k,(x-2*a/r+a*a/v)*k,1/(v+a),(1+a/v)*k};
        };
        V4 edge=circular(isco),last=edge;
        double integral=0;
        int first=ceil((isco-start)*scale);
        for(int i=first;i<=count;i++) {
            double r=start+i/double(scale);
            V4 orb=circular(r);
            integral+=.5*(1/last.w+1/orb.w)*(orb.y-last.y);
            double flux=9000*orb.z*orb.z*orb.w*orb.w*integral/sqrt(r);
            velocity[i]=Data{float(orb.w),float(orb.w*orb.z),0,float(flux)};
            material[i]=Data{float(log(r/rmin)),float(orb.z),float(.00018*orb.z/edge.z),0};
            last=orb;
        }
        double age=0,turn=0,previous=isco;
        for(int i=first-1;i>=0;i--) {
            double r=start+i/double(scale),D=r*r-2*r+a*a;
            double P=(r*r+a*a)*edge.x-a*edge.y,L=edge.y-a*edge.x;
            double ut=((r*r+a*a)*P/D+a*L)/(r*r),up=(a*P/D+L)/(r*r);
            double ur=-sqrt(2/(3*isco))*pow(isco/r-1,1.5);
            // A small radial drift carries the turbulent pattern through the ISCO.
            double dt=(previous-r)/(.00018*isco-ur/ut);
            age+=dt;
            turn+=dt*(up/ut-edge.z);
            velocity[i]=Data{float(ut),float(up),float(ur*r*r/D),0};
            material[i]=Data{float(log(isco/rmin)-.00018*age),float(edge.z),.00018f,float(turn)};
            previous=r;
        }
    }
};
static Orbits orbits;

struct Camera {
    double radius, elev, roll, azimuth, span, dx, dy, spin, phase;
    double cr,sr,ce,se,alpha,varpi,omega,rho;
    float mixA,mixB;
    void init() {
        phase-=floor(phase);
        float s=smooth(.02f,.98f,phase);
        float normalization=1/sqrtf(1-2*s*(1-s));
        mixA=(1-s)*normalization; mixB=s*normalization;
        cr=cos(roll); sr=sin(roll); ce=cos(elev); se=sin(elev);
        double r=radius, a=spin, d=r*r-2*r+a*a, b=r*r+a*a;
        double sigma=b*b-a*a*d*ce*ce;
        rho=sqrt(r*r+a*a*se*se);
        alpha=rho*sqrt(d/sigma);
        varpi=ce*sqrt(sigma)/rho;
        omega=2*a*r/sigma;
    }
};

struct Ray {
    RGB color={0,0,0};
    float trans=1;
    bool gasHit=false;
    RGB sky={0,0,0};
};

// Integrate in the rest frame of the gas. The two gas fields take turns
// carrying the flow across the loop point. Both move in the same direction.
static inline void gas(Ray &ray, float r, float z, float phi, float distance,
                       float delay, float l, float vr, float vz, float E, const Camera &c) {
    float index=(r-orbits.start)*orbits.scale;
    int k=int(index);
    auto sample=[&](const Data *d) { return d[k]+(index-k)*(d[k+1]-d[k]); };
    Data velocity=sample(orbits.velocity),flow=sample(orbits.material);
    float inverseG=velocity.x-l*velocity.y-vr*velocity.z;
    // Keep the gravitational shift. Compress the directional shift for the shot.
    float g=1/(E*(velocity.x+.048f*(inverseG-velocity.x)));
    constexpr float duration=48.f;
    float t=c.phase*duration-delay;
    float u=(phi-flow.w-t*flow.y)/float(tau),rad=flow.x+flow.z*t;
    // Shear the gas in height as well as in radius. Local curls bend
    // individual strands through the vertical column of the atmosphere.
    auto sampleGas=[&](float az, float rho) {
        float height=z*242;
        float curl=eddies(71*rho+.45f*height,256*az+.32f*height);
        return field.get(az+.00071f*height*(.25f+curl),rho+.0016f*height*curl);
    };
    Data p=sampleGas(u,rad), b=sampleGas(u+duration*flow.y/float(tau),rad-duration*flow.z);
    p=p*c.mixA+b*c.mixB;
    float rim=smooth(5.18f,8.85f,r+.35f*p.y);
    float inner=smooth(orbits.isco-.68f,6.21f,r+.36f*p.y);
    float taper=(.085f*smooth(orbits.start,orbits.isco,r)+.36f*inner+.555f*rim)
                 *smooth(24.85f,10.4f,r+1.88f*p.z);
    if(taper==0) return;
    float h=.00239f+.00129f*smooth(13,24,r)+.00192f*(1-rim);
    float d=(z/h-.975f*p.z)/max(.54f,1+.29f*p.y);
    // A turbulent atmosphere above and below the photosphere.
    float warp=(flow.x+logf(rmin/3.75f))*37.f+1.26f*p.z;
    float zeta=z/h;
    float billow=eddies(warp-.4f*zeta,zeta*.57f+.3f*p.y)
            +.7f*eddies(warp*2.f,zeta*1.47f+.78f*p.z)
            +.52f*eddies(warp*4.1f+.56f*p.w,zeta*4.3f+.51f*p.w);
    float column=expf(-1.4f*d*d+.87f*p.y+.58f*billow);
    float height=d*(.69f+.15f*p.y)-.8f*p.w-.75f*billow;
    float haze=.021f*expf(-.12f*height*height+1.45f*p.w+1.54f*billow);
    float opacity=(column+haze)*taper*.134f*distance*inverseG/h;
    float absorb=-expm1f(-opacity);
    if(absorb<.0000001f) return;
    float hot=expf(1.26f*p.x-.31f*p.y+.21f*p.w+.80f*billow);
    float outer=smooth(9.5f,20.f,r+.65f*p.y);
    float edge=smooth(4.85f,5.65f,r)*smooth(9.68f,6.5f,r);
    float local=(2.15f*velocity.w*(.25f+.75f*rim)+.97f*(1-inner)+3.85f*edge)
                 *(hot+.018f)*(1-.69f*outer);
    float observed=local*g*g*g*g;
    // Scattering darkens the photosphere at grazing angles.
    float mu=sat(abs(vz)/(r*inverseG*sqrtf(1-z*z)));
    float surface=column/(column+haze+1e-7f);
    float intensity=1.60f*observed*(.14f+(.65f+.43f*mu)*surface);
    intensity=24.f*intensity/(24.f+intensity);
    RGB rgb=thermal((1990.f+1690.f*surface)*(1.105f-.288f*outer)*(.36f+.64f*sqrtf(sqrtf(observed))));
    ray.color+=rgb*(intensity*absorb*ray.trans);
    ray.trans*=1-absorb;
}

// Kerr null geodesics in Mino time. Solve for inverse radius and a unit
// direction in a frame that turns with the dragging term in dphi/dlambda.
// This avoids a coordinate singularity when a ray crosses the rotation axis.
static Ray trace(const Camera &c,double x,double y,int quality,double jitter) {
    double X=x*c.cr+y*c.sr+c.dx, Y=-x*c.sr+y*c.cr+c.dy;
    double inv=1/sqrt(X*X+Y*Y+c.radius*c.radius);
    double E=c.alpha-c.omega*c.varpi*X*inv;
    double l=-c.varpi*X*inv/E, p=c.rho*Y*inv/E, a=c.spin, a2=a*a;
    double q=p*p+c.se*c.se*(l*l/(c.ce*c.ce)-a2);
    double b2=l*l+q, k=a2-b2, d=q+(l-a)*(l-a);
    double u=1/c.radius, stop=1/(1+sqrt(1-a2)+.0001);
    V4 pos={c.ce,0,c.se,u};
    V4 vel={-c.se*p,-l/c.ce,c.ce*p,sqrt(1+u*u*(k+u*(2*d-a2*q*u)))};
    auto accel=[&](V4 f){
        V4 acc=(-b2-2*a2*f.z*f.z)*f;
        acc.z+=a2*f.z;
        acc.w=f.w*(k+f.w*(3*d-2*a2*q*f.w));
        return acc;
    };
    auto drag=[&](double s){ return -a*s*(2-a*l*s)/(1-2*s+a2*s*s); };
    auto timeRate=[&](V4 f){
        double r=1/f.w;
        return r*r+a2*f.z*f.z+2*r*(r*r+a2-a*l)/(r*r-2*r+a2);
    };
    double step=.070/sqrt(max(20.,b2)), phi=c.azimuth, delay=-c.radius-2*log(c.radius);
    Ray ray;
    V4 f0=accel(pos);
    for(int i=0;i<460;++i) {
        double dt=vel.w>0?min(step,.235*pos.w):step;
        V4 mid=pos+.5*dt*vel;
        V4 m1=mid+(.125*dt*dt)*f0;
        V4 fm=accel(m1);
        V4 m2=mid+(.125*dt*dt)*fm;
        V4 end=pos+dt*vel+dt*dt/6*(f0+2*fm);
        V4 f1=accel(end);
        V4 vend=vel+dt/6*(f0+4*accel((2*m1+m2)/3.)+f1);
        if (end.w>=stop) break;
        if (end.w<=0) {
            double part=pos.w/(pos.w-end.w);
            V4 dir=pos+(end-pos)*part+.5*dt*dt*part*(part-1)*fm;
            phi+=dt*part*.5*drag(pos.w);
            ray.sky=RGB{float(cos(phi)*dir.x-sin(phi)*dir.y),
                        float(sin(phi)*dir.x+cos(phi)*dir.y),float(dir.z)};
            return ray;
        }
        double d0=dt*drag(pos.w),d1=dt*drag(end.w);
        double t0=dt*timeRate(pos),t1=dt*timeRate(end);
        double turn=(d0+4*dt*drag(m2.w)+d1)/6;
        double elapsed=(t0+4*dt*timeRate(m2)+t1)/6;
        if (quality && max(pos.w,end.w)>1/32.5 && min(pos.w,end.w)<1./orbits.start &&
            min(pos.z,end.z)<.049 && max(pos.z,end.z)>-.049) {
            ray.gasHit=true;
            // Resolve the vertical column and the radial filaments separately.
            double dz=end.z-pos.z, du=end.w-pos.w;
            double change=max(abs(dz)*374,abs(du)*66/m2.w);
            int n=clamp(int(1+change*quality),1,400);
            double off=1./n;
            // Use the endpoint derivatives to resolve time, angle, and
            // position inside the step, including near a radial turning point.
            auto orbital=[&](double z) {return -dt*l/(1-z*z);};
            double a0=d0+orbital(pos.z),a1=d1+orbital(end.z);
            double angle0=atan2(pos.y,pos.x)+phi;
            double angleStep=turn+(orbital(pos.z)+4*orbital(m2.z)+orbital(end.z))/6;
            V4 span=end-pos, first=span-dt*vel, last=dt*(vend+vel)-2*span;
            for(int j=0;j<n;) {
                // Keep the finest spacing close to the dense equatorial layer.
                double z=abs(pos.z+dz*j*off);
                int stride=min(n-j,1+min(3,int(z*94)));
                double t=(j+stride*jitter)*off;
                j+=stride;
                double s=t*(t-1);
                V4 point=pos+t*span+s*(first+t*last);
                if(abs(point.z)>.036 || point.w<=1/32.5 || point.w>=1./orbits.start) continue;
                double r=1/point.w;
                V4 velocity=(span+(2*t-1)*(first+t*last)+s*last)/dt;
                double angle=angle0+t*angleStep+s*(angleStep-a0+t*(a0+a1-2*angleStep));
                double lag=delay+t*elapsed+s*(elapsed-t0+t*(t0+t1-2*elapsed));
                gas(ray,r,point.z,angle,r*dt*off*stride,lag,l,velocity.w,velocity.z,E,c);
                if(ray.trans<.0001f) {ray.trans=0;return ray;}
            }
        }
        pos=end; vel=vend; f0=f1; phi+=turn; delay+=elapsed;
    }
    ray.trans=0;
    return ray;
}

// Sky in fixed celestial coordinates. A small, synthetic star catalog lives
// on a longitude/latitude grid. The 2 x 2 derivative maps its point sources
// onto the sensor, including magnification and elongation at the critical curve.
static float clouds(float x, float y, int octaves) {
    float v=0,amp=.62f;
    for(int i=0;i<octaves;++i) {
        v+=amp*noise(x,y);
        float t=1.68f*x+1.25f*y;
        y=1.68f*y-1.25f*x+64.84f; x=t-37.51f;
        amp*=.62f;
    }
    return v;
}
static RGB skyLight(const Data *p, int stride, float scale, RGB motion) {
    RGB dir=p->xyz;
    float w=dir.y*.58f+dir.z*.815f+.045f*dir.x;
    float v=dir.y*.815f-dir.z*.58f;
    float dust=clouds(v*7.8f+33.f,w*18-82.f,8);
    float milk=clouds(v*10.1f,w*24.f+17.f,8)
               +.17f*clouds(v*120.f,w*178.f,5);
    float lane=expf(-28*w*w);
    float veil=expf(-190*(w+.022f*dust)*(w+.022f*dust));
    float cloud=lane*expf(1.93f*milk-1.77f*veil*(.86f+dust));
    RGB radiance=RGB{.00162f,.00265f,.0052f}*(.96f+.41f*milk)
                 +RGB{.0115f,.0179f,.0285f}*cloud
                 +RGB{.008f,.006f,.005f}*veil*expf(1.65f*dust-1.85f*milk);
    if(fabsf(dir.z)>.9999f) return radiance;
    constexpr int nx=1496;
    constexpr float unit=nx/float(tau);
    float u0=atan2f(dir.y,-dir.x)*unit,v0=asinf(dir.z)*unit;
    float coslat=sqrtf(1-dir.z*dir.z);
    RGB x=(p[1].xyz-p[-1].xyz)*(.5f*unit);
    RGB y=(p[stride].xyz-p[-stride].xyz)*(.5f*unit);
    float a=(dir.y*x.x-dir.x*x.y)/coslat,b=(dir.y*y.x-dir.x*y.y)/coslat;
    float c=x.z/coslat, d=y.z/coslat;

    float width=max(.41f,.392f*powf(scale,.83f));
    float du=(dir.y*motion.x-dir.x*motion.y)*unit/coslat;
    float dv=motion.z*unit/coslat;
    float xx=(a*a+b*b)*width*width+.000047f+du*du/12;
    float xy=(a*c+b*d)*width*width+du*dv/12;
    float yy=(c*c+d*d)*width*width+.000047f+dv*dv/12;
    float area=xx*yy-xy*xy;
    if(area>1.4f || max(xx,yy)>4.f || area<1.e-8f) return radiance;
    float amp=min(.035f/sqrtf(area),3.3f)*coslat*smooth(.9999f,.995f,abs(dir.z))*smooth(1.4f,.32f,area)*smooth(4,1.5f,max(xx,yy));
    float radiusX=sqrtf(xx)*4.f/coslat,radiusY=sqrtf(yy)*4.f;
    for(int iy=floorf(v0-radiusY);iy<=v0+radiusY;++iy) {
        for(int ix=floorf(u0-radiusX);ix<=u0+radiusX;++ix) {
            uint32_t key=hash32(((ix+nx)%nx)*0x949fd35bu+iy*0x360d2643u);
            float dx=(ix+rand01(key)-u0)*coslat,dy=iy+rand01(key+1)-v0;
            float falloff=(yy*dx*dx+xx*dy*dy-2*xy*dx*dy)/area;
            if(falloff>16.f) continue;
            float mag=rand01(key+2);
            float flux=.00195f*powf(.018f+mag,-1.55f);
            float temp=rand01(key+3);
            RGB color=thermal(3020.f+12900.f*temp*temp);
            radiance+=color*(amp*flux*expf(-.5f*falloff)*(.44f+1.02f*lane));
        }
    }
    return radiance;
}

// Distance in screen units from the critical curve, using the double root
// of the radial potential. Higher-order images can be much thinner than a pixel.
static double critical(const Camera &c,double x,double y) {
    double X=x*c.cr+y*c.sr+c.dx, Y=-x*c.sr+y*c.cr+c.dy;
    double a=c.spin, inv=1/sqrt(X*X+Y*Y+c.radius*c.radius);
    double E=c.alpha-c.omega*c.varpi*X*inv;
    double l=-c.varpi*X*inv/E, p=c.rho*Y*inv/E;
    double q=p*p+c.se*c.se*(l*l/(c.ce*c.ce)-a*a);
    double r=3-2*a*l/9;
    for(int i=0;i<5;i++) {
        r-=(r*r*(r-3)+a*(a*(r+1)+l*(r-1)))/(3*r*r-6*r+a*a+a*l);
    }
    double b=r*r+a*a-a*l;
    return (q+(l-a)*(l-a)-b*b/(r*r-2*r+a*a))/10;
}

extern "C" uint64_t render(float *out,int width,int height,int threads,int size,int quality,
                       int samples,int ringSamples,const double *params) {
    field.build(size,threads);
    orbits.build(params[7]);
    vector<Camera> camera(ringSamples);
    vector<V4> offsets(ringSamples);
    for(int i=0;i<ringSamples;i++) {
        auto &c=camera[i];
        c=Camera{params[0],params[1],params[2],params[3],params[4],params[5],params[6],params[7],params[8]};
        c.init();
        params+=9;
        // Mirrored samples for pixel x, pixel y and depth in the gas cell.
        // The camera poses arrive in the same order from astra.py.
        int k=(i+1)/2;
        auto offset=[&](double step) {
            return (i&1?1.:-1.)*(k*step-nearbyint(k*step));
        };
        offsets[i]=V4{offset(-.19063692),offset(.30278873),.5+offset(-.13548034),0};
    }
    const Camera &c=camera[0];
    Data *rgba=reinterpret_cast<Data *>(out);
    vector<Data> sky(width*height);
    vector<RGB> motion(width*height);
    vector<uint64_t> paths(height);
    rows(height,threads,[&](int y) {
        uint64_t total=0;
        for(int x=0;x<width;++x) {
            int index=y*width+x;
            double px=x+.5-width*.5, py=y+.5-height*.5, scale=c.span/height;
            double cx=px*scale, cy=py*scale, b=hypot(cx,cy);
            Ray center=trace(c,cx,cy,quality,.5);
            int count=center.gasHit?samples:1;
            if(abs(b-5.15)<2.45) {
                double delta=critical(c,cx,cy);
                if(abs(delta)<.012+1.45*scale) count=ringSamples;
                else if(delta>0 && delta<.12+1.6*scale) count=max(samples,2*(ringSamples/8)+1);
            }
            RGB light=center.color;
            total+=count;
            float transparency=center.trans;
            RGB drift={0,0,0};
            for(int s=1;s<count;++s) {
                const auto &cs=camera[s];
                V4 pos=offsets[s];
                Ray ray=trace(cs,(px+pos.x)*cs.span/height,(py+pos.y)*cs.span/height,quality,pos.z);
                light+=ray.color;
                transparency+=ray.trans;
            }
            if(transparency>.01f && camera.size()>2 && camera[1].phase!=c.phase) {
                auto exit=[&](int i){
                    const auto &cam=camera[i];
                    return trace(cam,px*cam.span/height,py*cam.span/height,0,.5).sky;
                };
                // The first pair spans part of the full shutter interval.
                drift=(exit(1)-exit(2))/(2*.45337608f);
                total+=2;
            }
            sky[index].xyz=center.sky;
            sky[index].w=transparency/count;
            motion[index]=drift;
            rgba[index]=Data{light.x/count,light.y/count,light.z/count,1};
        }
        paths[y]=total;
    });
    rows(height,threads,[&](int y) {
        for(int x=0;x<width;++x) {
            int i=y*width+x;
            if(sky[i].w<.0001f) continue;
            int j=clamp(y,1,height-2)*width+clamp(x,1,width-2);
            if(sky[j].w>.0001f) rgba[i].xyz+=sky[i].w*skyLight(&sky[j],width,height/1080.f,motion[j]);
        }
    });
    uint64_t total=0;
    for(auto n:paths) total+=n;
    return total;
}
