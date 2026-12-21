import * as T from "three"

// The outer wall, not the drivable approach. Keep these effects out of the hit-test group.
const fires = [-63, 62]
const wallZ = -150
const roof = new T.Vector3(30, 26.7, -144.9)
const lookout = new T.Vector3(-39, 17.55, -158)

type Air = { noiseMap: T.Uniform<T.Texture>; clock: T.Uniform<number> }

// Both fires share one upright card batch. The turbulence is advected faster at the base,
// where the flames heat the underside of the slower, rolling soot column.
function plumes(air: Air) {
  const material = new T.ShaderMaterial({
    uniforms: air,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec2 vUv;
      varying float phase, range;
      void main() {
        vUv = uv;
        phase = instanceMatrix[3].x;
        vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.);
        range = -p.z;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      uniform float clock;
      uniform sampler2D noiseMap;
      varying vec2 vUv;
      varying float phase, range;
      void main() {
        vec2 p = vUv - vec2(.5, .12);
        p.x -= p.y * (.21 + .04 * sin(phase + p.y * 9.));
        vec2 flow = p - vec2(phase * .034, clock * .035);
        float detail = texture2D(noiseMap, flow * 4.2).r - .5;
        float soot = texture2D(noiseMap, flow * .86 + .05 * detail).r + .24 * detail;
        float edge = 1. - smoothstep(.1, .46, abs(vUv.x - .5));
        edge *= 1. - smoothstep(.44, .88, p.y);
        float radius = abs(p.x) / max(.065, .085 + p.y * .29);
        float cloud = smoothstep(.14, .64, soot - .22 * radius) * edge;
        float heat = exp(-length(p * vec2(10., 11.))) * (.55 + soot);
        vec2 uv = vec2(p.x * 5. + phase, p.y * 2.3 - clock * .38);
        float tongues = texture2D(noiseMap, uv + .06 * detail).r;
        float flame = .82 * tongues + .48 * soot - 3.3 * abs(p.x) - 4.5 * abs(p.y);
        vec3 fire = mix(vec3(1.,.116,.018), vec3(2.,1.,.48), smoothstep(.29,.56,flame));
        vec3 smoke = mix(vec3(.005,.006,.01), vec3(.046,.054,.068), 1. - soot);
        smoke += vec3(1.4,.28,.055) * heat * heat;
        vec3 color = mix(smoke, fire, smoothstep(.13,.41,flame));
        float alpha = max(.92 * cloud, min(1., heat * 2.6));
        alpha = max(alpha, smoothstep(.09, .24, flame));
        alpha *= smoothstep(0.,.085,vUv.y) * (1. - smoothstep(190., 370., range));
        gl_FragColor = vec4(color, alpha);
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(), material, fires.length)
  for (const [i, x] of fires.entries()) {
    const size = i ? 63 : 50
    const pose = new T.Matrix4().makeScale(size, size, 1)
    mesh.setMatrixAt(i, pose.setPosition(x, 6.4 + size * 0.38, wallZ))
  }
  return mesh
}

function embers(clock: T.Uniform<number>) {
  const geometry = new T.BufferGeometry()
  const sparks = []
  for (const x of fires) {
    for (let i = 0; i < 60; i++) sparks.push(x + 6 * Math.sin(i * 51), 6.5, wallZ + Math.sin(i))
  }
  geometry.setAttribute("position", new T.Float32BufferAttribute(sparks, 3))
  geometry.computeBoundingSphere()
  if (geometry.boundingSphere) geometry.boundingSphere.radius += 27
  const material = new T.ShaderMaterial({
    uniforms: { clock },
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    vertexShader: `
      uniform float clock;
      varying float intensity;
      void main() {
        float seed = float(gl_VertexID);
        float age = fract(seed * .618 + clock * (.24 + .09 * sin(seed)));
        vec3 p = position;
        p.x += age * (4. + 4. * sin(seed * 3. + age * 8.));
        p.y += age * (16. + 7. * cos(seed * 32.));
        vec4 view = modelViewMatrix * vec4(p, 1.);
        intensity = sin(age * 3.14159) * (1. - smoothstep(200., 320., -view.z));
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp(310. / -view.z, 1., 5.);
      }`,
    fragmentShader: `
      varying float intensity;
      void main() {
        float alpha = 1. - smoothstep(.04,.5,length(gl_PointCoord - .5));
        gl_FragColor = vec4(1., .53, .19, alpha * intensity);
      }`,
  })
  return new T.Points(geometry, material)
}

// Scattered light on the approach. Vertical wisps turn edge-on in the overhead view.
function mist(air: Air) {
  const banks = [
    [roof.x, roof.y, roof.z, 15, 15, 0xbddcff],
    [lookout.x, lookout.y, lookout.z, 11, 11, 0x95b2da],
    [fires[0], 10, wallZ + 10, 66, 45, 0xe56737],
    [fires[1], 10, wallZ + 10, 71, 58, 0xe56737],
    [-30, 2.3, -116, 140, 17, 0x5c6b83],
    [56, 2.8, -93, 105, 18, 0x546c90],
    [6, 1.4, -58, 91, 10, 0x6283ae],
    [-16, 0.9, -27, 48, 5, 0x607892],
  ]
  const material = new T.ShaderMaterial({
    uniforms: air,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    vertexShader: `
      varying vec2 p, flow;
      varying vec3 color;
      varying float range, width;
      void main() {
        vec4 world = instanceMatrix * vec4(position, 1.);
        vec4 view = modelViewMatrix * world;
        p = uv * 2. - 1.;
        flow = world.xy;
        width = instanceMatrix[0].x;
        range = -view.z;
        color = instanceColor;
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      uniform float clock;
      uniform sampler2D noiseMap;
      varying vec2 p, flow;
      varying vec3 color;
      varying float range, width;
      void main() {
        float r = length(p);
        float alpha;
        if (width < 20.) {
          alpha = 1.6 * exp(-r * r * 340.) + .48 * exp(-r * 4.9);
        } else {
          vec2 drift = flow * vec2(.031, .055) - vec2(clock * .009, 0.);
          float density = texture2D(noiseMap, drift).r;
          alpha = (.14 + .49 * density) * pow(max(0., 1. - r), 1.65);
          alpha *= smoothstep(0., 1.3, flow.y);
        }
        alpha *= smoothstep(16.,43.,range) * (1. - smoothstep(210.,370.,range));
        gl_FragColor = vec4(color, alpha);
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(), material, banks.length)
  banks.forEach(([x, y, z, w, h, color], i) => {
    mesh.setMatrixAt(i, new T.Matrix4().makeScale(w, h, 1).setPosition(x, y, z))
    mesh.setColorAt(i, new T.Color(color))
  })
  return mesh
}

function searchlights(air: Air) {
  // Feather the silhouettes of the shafts, and fade out before a beam reaches a player
  // or the ground. No projected shapes on the play surface to confuse with attack cues.
  const material = new T.ShaderMaterial({
    uniforms: air,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    vertexShader: `
      varying vec3 radial, point, axis;
      varying vec2 dustUv;
      varying float distanceAlong;
      void main() {
        axis = normalMatrix[1];
        radial = normalMatrix * vec3(position.x, 0., position.z);
        point = (modelViewMatrix * vec4(position, 1.)).xyz;
        dustUv = (modelMatrix * vec4(position, 1.)).xy * .028;
        distanceAlong = uv.y;
        gl_Position = projectionMatrix * vec4(point, 1.);
      }`,
    fragmentShader: `
      uniform float clock;
      uniform sampler2D noiseMap;
      varying vec3 radial, point, axis;
      varying vec2 dustUv;
      varying float distanceAlong;
      void main() {
        float t = distanceAlong;
        vec3 eye = -normalize(point);
        float taper = .087 * dot(axis, eye);
        float center = max(.12, length(cross(axis, eye)) - taper);
        float path = clamp((dot(normalize(radial), eye) - taper) / center, 0., 1.);
        float dust = texture2D(noiseMap, dustUv + vec2(clock * .009, t)).r;
        float light = path * path * (.66 + .66 * dust) * (1. - smoothstep(.2,1.,t));
        light *= smoothstep(8.,32.,-point.z) * (1. - smoothstep(210.,360.,-point.z));
        gl_FragColor = vec4(.63,.8,1., light * .78 / (.63 + 4. * t));
      }`,
  })
  const geometry = new T.CylinderGeometry(9, 0.32, 100, 24, 1, true).translate(0, 50, 0)
  const main = new T.Mesh(geometry, material)
  main.position.copy(roof)
  const far = new T.Mesh(geometry, material)
  far.position.copy(lookout)
  const axis = new T.Vector3(0, 1, 0)
  const dir = new T.Vector3()
  return {
    main,
    far,
    update(time: number) {
      dir.set(-43 + 12 * Math.sin(time * 0.13), -27, 87).normalize()
      main.quaternion.setFromUnitVectors(axis, dir)
      dir.set(-55, 55, -65 + 18 * Math.sin(time * 0.09)).normalize()
      far.quaternion.setFromUnitVectors(axis, dir)
    },
  }
}

export function gateHaze(scene: T.Scene, noise: T.Texture, clock: T.Uniform<number>) {
  const air = { noiseMap: new T.Uniform(noise), clock }
  const beams = searchlights(air)
  scene.add(plumes(air), embers(clock), beams.main, beams.far, mist(air))
  for (const x of fires) {
    const fire = new T.PointLight(0xff803d, 152, 32)
    fire.position.set(x, 8, wallZ + 7)
    scene.add(fire)
  }
  return beams.update
}
