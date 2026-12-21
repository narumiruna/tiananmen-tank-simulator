import * as T from "three"
import { gateHaze } from "./night-gate"
import { reflections, turbulence } from "./night-textures"

function skyDome(sky: T.Texture, noise: T.Texture, clock: T.Uniform<number>) {
  sky.wrapS = T.MirroredRepeatWrapping
  const material = new T.ShaderMaterial({
    uniforms: { clouds: { value: sky }, noiseMap: { value: noise }, clock },
    side: T.BackSide,
    depthWrite: false,
    vertexShader: `
      varying vec3 dir;
      void main() {
        dir = position;
        gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.)).xyww;
      }`,
    fragmentShader: `
      uniform sampler2D clouds, noiseMap;
      uniform float clock;
      varying vec3 dir;
      void main() {
        vec3 d = normalize(dir);
        float altitude = max(d.y, 0.);
        vec2 p = d.xz * .38 / (altitude + .21) - vec2(clock * .0018, 0.);
        vec2 detail = vec2(atan(d.x, -d.z)/3.14159 + .5, altitude * 2.1 + .03);
        float high = texture2D(clouds, detail).r;
        float wisp = texture2D(noiseMap, p * 3.1).r - .5;
        float cover = texture2D(noiseMap, p + wisp * .038).r + .3 * wisp;
        float light = smoothstep(.19, .88, cover + .18 * high);
        float glow = max(dot(d, normalize(vec3(38.,38.,-82.))), 0.);
        float moon = pow(glow, 18.) * .13 + pow(glow, 170.) * .40;
        vec3 sky = vec3(.004,.008,.015) + vec3(.42,.68,1.) * (.048 + moon) * light * light;
        float fire = exp(-13. * altitude) * (.2 + .8 * light);
        sky += vec3(.15,.057,.025) * fire;
        sky = mix(vec3(.084,.107,.14), sky, smoothstep(0., .14, altitude));
        gl_FragColor = vec4(sky, 1.);
        #include <colorspace_fragment>
      }`,
  })
  const dome = new T.Mesh(new T.SphereGeometry(380, 56, 24), material)
  // Draw only the visible sky pixels, behind opaque scenery even in the overhead view.
  dome.renderOrder = 1
  return dome
}

export function createNight(scene: T.Scene, sky: T.Texture) {
  const clock = new T.Uniform(0)
  const noise = turbulence()
  const dome = skyDome(sky, noise, clock)
  scene.environment = reflections()
  scene.fog = new T.FogExp2(0x4b5d74, 0.0043)
  const sun = new T.DirectionalLight(0xb4d7ff, 1.38)
  sun.castShadow = true
  sun.shadow.mapSize.set(1536, 1536)
  Object.assign(sun.shadow.camera, {
    left: -21,
    right: 21,
    bottom: -21,
    top: 21,
    near: 50,
    far: 156,
  })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias = 0.025
  sun.shadow.bias = -0.00016
  sun.shadow.radius = 2.5
  const fill = new T.HemisphereLight(0xc4d9ff, 0x9e9aa1, 0.54)
  const rim = new T.DirectionalLight(0xffc495, 0.46)
  rim.position.set(-1, 0.18, 0.43)
  scene.add(dome, sun, sun.target, fill, rim)
  const aim = gateHaze(scene, noise, clock)
  aim(0)
  return {
    sun,
    dome,
    update(time: number, reduced: boolean) {
      clock.value = reduced ? 0 : time
      aim(clock.value)
    },
  }
}
