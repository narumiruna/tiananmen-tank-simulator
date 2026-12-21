import * as T from "three"
import { facadeAtlas } from "./facade-atlas"
import { turbulence } from "./night-textures"

const face = `
  varying vec2 metres;
  varying vec3 sight;
  flat varying vec2 span, scale;
  flat varying float shops;
  flat varying vec3 exposure;
  flat varying float style, seed, roof, flank;
`

export function facadeMaterial() {
  const atlas = facadeAtlas()
  const rain = turbulence()
  const material = new T.ShaderMaterial({
    fog: true,
    uniforms: {
      ...T.UniformsUtils.clone(T.UniformsLib.fog),
      cutaway: { value: false },
      atlas: { value: atlas },
      rain: { value: rain },
    },
    vertexShader: `
      #include <fog_pars_vertex>
      uniform bool cutaway;
      ${face}
      void main() {
        vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz),
                         length(instanceMatrix[2].xyz));
        roof = abs(normal.y);
        flank = abs(normal.x);
        float height = cutaway ? 1.2 : size.y;
        span = vec2(flank > .5 ? size.z : size.x, roof > .5 ? size.z : height);
        metres = vec2(uv.x, 1. - uv.y) * span;

        vec2 site = instanceMatrix[3].xz;
        vec2 block = fract(site * vec2(.31783, .75488));
        float building = fract((block.x + 5.3) * (block.y + 8.7));
        style = floor(building * 3.);
        seed = fract(dot(site, vec2(.1031, .2697)) + dot(normal.xz, vec2(.54, .27)));
        // Reserve 4 m for the ground floor and 60 cm for the cornice.
        float width = style == 0. ? 3.2 : style == 1. ? 3.6 : 4.1;
        vec2 upper = vec2(span.x, max(span.y - 4.6, 1.));
        vec2 bays = max(vec2(1.), floor(upper / vec2(width, 3.45) + .5));
        scale = roof > .5 ? floor(span / 7. + .5) / span : bays / upper;
        shops = floor(span.x / 8. + .5);
        vec3 n = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        float moon = max(0., dot(n, normalize(vec3(38., 38., -82.))));
        exposure = vec3(.63,.68,.76) + vec3(.49,.68,.89) * moon
                 + vec3(.24,.09,.025) * max(-n.x, 0.);
        exposure *= .8 + .44 * fract(building * 17.);
        vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.);
        if (cutaway) world.y = (position.y + .5) * height;
        sight = world.xyz - cameraPosition;
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      #include <fog_pars_fragment>
      ${face}
      uniform sampler2D atlas, rain;

      float hash(vec2 cell) {
        vec3 p = fract((cell.xyx + seed * 71.) * vec3(.1031,.11369,.13787));
        p += dot(p, p.yzx + 19.19);
        return fract((p.x + p.y) * p.z);
      }

      void main() {
        vec2 edge = min(metres, span - metres);
        float ground = span.y - metres.y;
        bool street = roof < .5 && ground <= 4.;
        vec2 repeat = street ? vec2(shops / span.x, .25) : scale;
        float start = street ? span.y - 4. : .6 * (1. - roof);
        vec2 tile = (metres - vec2(0., start)) * repeat;
        vec2 cell = floor(tile);
        float r = hash(cell);
        vec2 origin;
        if (roof > .5) {
          origin = vec2(floor(r * 8.), 7.);
        } else if (street) {
          // Service bays on the returns, a recessed lobby in the office blocks.
          float shop = mod(floor(seed * 12.) + cell.x * 5., 12.);
          if (flank > .5) shop = 12. + mod(floor(seed * 4.) + cell.x, 4.);
          else if (style == 2.) shop = cell.x == floor(shops * .5) ? 14. : 13.;
          origin = vec2(mod(shop, 4.) * 2., 3. + floor(shop / 4.));
        } else {
          origin = vec2(r > .96 ? 6. + step(.98, r) : floor(r * 6.25), style);
        }

        // Differentiate in metres, before the atlas lookup jumps to another bay.
        vec2 dx = dFdx(metres) * repeat, dy = dFdy(metres) * repeat;
        vec2 inset = clamp(.6 * (abs(dx) + abs(dy)), .004, .4);
        vec2 local = clamp(fract(tile), inset, 1. - inset);
        vec2 extent = vec2(street ? 2. : 1., 1.);
        vec4 sampleBay = textureGrad(atlas, (origin + local * extent) / 8.,
                                     dx * extent / 8., dy * extent / 8.);
        vec3 paint = sampleBay.rgb;
        if (roof > .5) {
          float rim = min(edge.x, edge.y);
          paint *= .42 + .58 * smoothstep(.2, 1.25, rim);
          if (rim < .23) paint = vec3(.059,.065,.073);
        } else if (span.y < 4.) {
          // Overhead cutaways expose just the plinth, not compressed shops.
          paint = vec3(.016,.018,.021) * (.48 + .52 * smoothstep(0., .7, ground));
          if (metres.y < .13) paint *= 1.9;
        } else {
          float sky = smoothstep(.08, .72, normalize(sight).y);
          paint += vec3(.009,.016,.027) * (1. - sampleBay.a) * sky;
          paint *= .22 + .78 * smoothstep(0., 2.6, ground);
          paint *= .71 + .29 * smoothstep(0., .9, edge.x);
          paint *= .52 + .48 * smoothstep(.56, 1.28, metres.y);
          if (metres.y < .6) {
            paint = vec3(.019,.021,.023) * (.42 + 1.6 * step(.43, metres.y) + step(metres.y,.09));
          }
        }
        vec2 p = metres + seed * 50.;
        float stain = texture2D(rain, p * .044).r;
        float drip = texture2D(rain, p * vec2(.69,.046)).r;
        float grit = texture2D(rain, p * 2.4).r;
        float weather = clamp(1.05 * stain + .83 * drip + .61 * grit - .28, .19, 1.59);
        gl_FragColor = vec4(paint * exposure * weather, 1.);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  })
  material.addEventListener("dispose", () => {
    atlas.dispose()
    rain.dispose()
  })
  return material
}
