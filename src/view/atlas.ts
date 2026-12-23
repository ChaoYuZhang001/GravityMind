import { clamp } from '../core/model'
import { palette, tile } from './material'
import { fontFamily, type Body } from './paint'

// Each overview label uses a small part of a 2× atlas. Positions change every
// frame, but no text rasterization or full-window overlay repaint is necessary.
const columns = 4,
  cellW = 364,
  cellH = 44,
  limit = 96
const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec4 rect;
uniform vec2 viewport;
uniform vec2 atlasSize;
out vec2 coord;
void main(){
  int id=gl_VertexID;
  vec2 corner=vec2(float(id&1),float(id>>1));
  vec2 p=rect.xy+(corner-0.5)*vec2(rect.z,22.);
  gl_Position=vec4(p*vec2(2.,-2.)/viewport+vec2(-1.,1.),0.,1.);
  vec2 origin=vec2(mod(rect.w,4.)*364.,floor(rect.w/4.)*44.);
  coord=(origin+corner*vec2(rect.z*2.,44.))/atlasSize;
}`
const fragment = `#version 300 es
precision highp float;
uniform sampler2D sheet;
uniform float fade;
in vec2 coord;
out vec4 ink;
void main(){
  vec4 pixel=texture(sheet,coord);
  ink=vec4(pixel.rgb,pixel.a*fade);
}`

export function linkProgram(gl: WebGL2RenderingContext, vs: string, fs: string) {
  const program = gl.createProgram()!
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ] as const) {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, src)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
      throw new Error(String(gl.getShaderInfoLog(shader)))
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw new Error(String(gl.getProgramInfoLog(program)))
  return program
}
export class Atlas {
  private vao: WebGLVertexArrayObject
  private prog: WebGLProgram
  private buf: WebGLBuffer
  private pixels: WebGLTexture
  private rects = new Float32Array(limit * 4)
  private entries: { b: Body; w: number }[] = []
  private scene?: Body[]
  private dark = false
  private height = cellH
  private size: WebGLUniformLocation | null
  private viewport: WebGLUniformLocation | null
  private fade: WebGLUniformLocation | null
  constructor(private gl: WebGL2RenderingContext) {
    this.prog = linkProgram(gl, vertex, fragment)
    this.vao = gl.createVertexArray()!
    this.buf = gl.createBuffer()!
    this.pixels = gl.createTexture()!
    this.size = gl.getUniformLocation(this.prog, 'atlasSize')
    this.viewport = gl.getUniformLocation(this.prog, 'viewport')
    this.fade = gl.getUniformLocation(this.prog, 'fade')
    gl.bindVertexArray(this.vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf)
    gl.bufferData(gl.ARRAY_BUFFER, this.rects.byteLength, gl.DYNAMIC_DRAW)
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribDivisor(0, 1)
    gl.bindVertexArray(null)
    gl.bindTexture(gl.TEXTURE_2D, this.pixels)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  }
  private prepare(scene: Body[], dark: boolean) {
    const gl = this.gl
    this.scene = scene
    this.dark = dark
    const hubs = scene.filter((b) => b.n.mass >= 9 && b.n.glyph !== 'none').slice(0, limit)
    this.entries = []
    if (!hubs.length) return
    const w = cellW * columns,
      h = (this.height = cellH * Math.ceil(hubs.length / columns))
    const sheet = tile(w, h),
      ctx = sheet.getContext('2d')!
    ctx.scale(2, 2)
    ctx.font = '570 11px ' + fontFamily
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (let i = 0; i < hubs.length; i++) {
      const b = hubs[i],
        size = Math.min(cellW / 2, Math.ceil(ctx.measureText(b.title).width) + 18)
      const x = ((i % columns) * cellW) / 2,
        y = (Math.floor(i / columns) * cellH) / 2
      ctx.beginPath()
      ctx.roundRect(x + 2, y + 2, size - 4, 18, 5)
      ctx.fillStyle = dark ? '#1b2437ef' : '#fffffff4'
      ctx.fill()
      ctx.lineWidth = 0.8
      ctx.strokeStyle = palette[b.n.color].edge + '98'
      ctx.stroke()
      ctx.fillStyle = dark ? palette[b.n.color].light : '#243147'
      ctx.fillText(b.title, x + size * 0.5, y + 11.4, size - 12)
      this.entries.push({ b, w: size })
    }
    gl.bindTexture(gl.TEXTURE_2D, this.pixels)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet)
  }
  draw(scene: Body[], dark: boolean, w: number, h: number, z: number, dim: boolean) {
    if (this.scene !== scene || this.dark !== dark) this.prepare(scene, dark)
    const gl = this.gl,
      p = this.rects
    let count = 0
    for (let i = 0; i < this.entries.length; i++) {
      const { b, w: width } = this.entries[i]
      if (!b.inside) continue
      const x = Math.round(b.x),
        y = Math.round(b.y + b.r + 14)
      let overlap = false
      for (let k = 0; k < count; k += 4)
        if (Math.abs(p[k + 1] - y) < 22 && Math.abs(p[k] - x) < (width + p[k + 2]) / 2) {
          overlap = true
          break
        }
      if (overlap) continue
      p[count++] = x
      p[count++] = y
      p[count++] = width
      p[count++] = i
      b.labelX = x
      b.labelY = y
      b.labelH = 18
      b.labelW = width
    }
    if (!count) return
    gl.useProgram(this.prog)
    gl.bindVertexArray(this.vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf)
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, p, 0, count)
    gl.uniform2f(this.size, columns * cellW, this.height)
    gl.uniform2f(this.viewport, w, h)
    gl.uniform1f(this.fade, clamp((z - 0.09) / 0.027, 0, 1) * (dim ? 0.54 : 1))
    gl.bindTexture(gl.TEXTURE_2D, this.pixels)
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count >> 2)
    gl.bindVertexArray(null)
  }
}
