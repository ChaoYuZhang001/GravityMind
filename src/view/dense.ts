import { Atlas, linkProgram } from './atlas'
import { palette } from './material'
import { radiusOf, type Camera, type Graph, type Tone } from '../core/model'

const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec2 position;
layout(location=1) in vec4 pigment;
uniform vec2 centre;
uniform vec2 screen;
uniform vec4 lens; // zoom, device scale, rotation, monochrome
uniform int mode;
out vec3 tint;
out float small;
void main(){
  vec2 v=(position-centre)*lens.x;
  if(lens.z>0.5) v=vec2(-v.y,v.x);
  gl_Position=vec4(v*vec2(2.0,-2.0)/screen,0.,1.);
  float r=clamp(pigment.w*lens.x,1.8,220.0);
  gl_PointSize=(r*3.3+0.7)*lens.y;
  small=smoothstep(1.4,6.0,r);
  tint=pigment.rgb;
}`
const fragment = `#version 300 es
precision highp float;
in vec3 tint;
in float small;
uniform int mode;
uniform float light;
out vec4 ink;
void main(){
  if(mode==1) {ink=vec4(mix(vec3(.47,.57,.72),tint,.65),.34*light);return;}
  if(mode==2) {ink=vec4(.99,.19,.28,.77);return;}
  if(mode==3) {ink=vec4(.25,.38,.99,.59);return;}
  vec2 p=(gl_PointCoord-.5)*3.3;
  float r=length(p);
  if(r>1.62)discard;
  float a=1.0-smoothstep(.86,1.05,r);
  float b=clamp(dot(p,vec2(-.25,-.5))+.23,0.,.9);
  vec3 c=mix(tint,vec3(1),small*b*b*1.16);
  c+=vec3(.24)*small*smoothstep(.75,1.,r);
  float halo=.21*(1.-smoothstep(.8,1.64,r));
  ink=vec4(c,max(halo,a)*light);
}`

/** Reusable, indexed GPU batches. All nodes and all links remain in the scene at overview zoom. */
export class DenseLayer {
  readonly atlas: Atlas
  private gl: WebGL2RenderingContext
  private program: WebGLProgram
  private position: WebGLBuffer
  private pigment: WebGLBuffer
  private elements: WebGLBuffer
  private uniforms: Record<string, WebGLUniformLocation | null> = {}
  private lengths = [0, 0, 0]
  private n = 0
  lost = false
  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      premultipliedAlpha: true,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
    })
    if (!gl) throw new Error('WebGL2 unavailable')
    this.gl = gl
    canvas.addEventListener('webglcontextlost', (ev) => {
      ev.preventDefault()
      this.lost = true
    })
    this.atlas = new Atlas(gl)
    const program = (this.program = linkProgram(gl, vertex, fragment))
    gl.useProgram(program)
    for (const name of ['mode', 'centre', 'screen', 'lens', 'light'])
      this.uniforms[name] = gl.getUniformLocation(this.program, name)
    this.position = gl.createBuffer()!
    this.pigment = gl.createBuffer()!
    this.elements = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, this.position)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    gl.enableVertexAttribArray(0)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pigment)
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0)
    gl.enableVertexAttribArray(1)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.elements)
    gl.enable(gl.BLEND)
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.clearColor(0, 0, 0, 0)
  }
  setGraph(graph: Graph, indices: Map<string, number>) {
    const gl = this.gl
    this.n = graph.nodes.length
    const colors = new Float32Array(this.n * 4),
      cache = new Map<Tone, number[]>()
    for (let i = 0; i < this.n; i++) {
      const n = graph.nodes[i]
      if (!cache.has(n.color))
        cache.set(
          n.color,
          palette[n.color].solid
            .slice(1)
            .match(/../g)!
            .map((x) => parseInt(x, 16) / 255),
        )
      colors.set(cache.get(n.color)!, i * 4)
      colors[i * 4 + 3] = radiusOf(n)
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.position)
    gl.bufferData(gl.ARRAY_BUFFER, this.n * 8, gl.DYNAMIC_DRAW)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pigment)
    gl.bufferData(gl.ARRAY_BUFFER, colors, gl.STATIC_DRAW)
    const lists: number[][] = [[], [], []]
    for (const link of graph.edges)
      lists[link.kind === 'conflict' ? 1 : link.kind === 'derive' ? 2 : 0].push(
        indices.get(link.from)!,
        indices.get(link.to)!,
      )
    this.lengths = lists.map((l) => l.length)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.elements)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(lists.flat()), gl.STATIC_DRAW)
  }
  draw(camera: Camera, data: Float32Array, rotated: boolean, dim: boolean, dpr: number, edges: boolean) {
    const gl = this.gl,
      u = this.uniforms,
      w = this.canvas.width,
      h = this.canvas.height
    gl.useProgram(this.program)
    gl.viewport(0, 0, w, h)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.position)
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data)
    gl.uniform2f(u.centre, camera.x, camera.y)
    gl.uniform2f(u.screen, w / dpr, h / dpr)
    gl.uniform4f(u.lens, camera.zoom, dpr, +rotated, 0)
    gl.uniform1f(u.light, dim ? 0.42 : 1)
    if (edges) {
      let offset = 0
      for (let i = 0; i < this.lengths.length; i++) {
        gl.uniform1i(u.mode, i + 1)
        gl.drawElements(gl.LINES, this.lengths[i], gl.UNSIGNED_INT, offset)
        offset += this.lengths[i] * 4
      }
    }
    gl.uniform1i(u.mode, 0)
    gl.drawArrays(gl.POINTS, 0, this.n)
  }
}
