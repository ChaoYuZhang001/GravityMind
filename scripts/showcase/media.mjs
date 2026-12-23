import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { once } from 'node:events'
export const work = resolve(process.env.FILM_DIR || 'artifacts/movie')
mkdirSync(work, { recursive: true })
export const FF =
  process.env.FFMPEG ||
  (() => {
    try {
      return execFileSync(
        'python3',
        ['-c', 'import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())'],
        { encoding: 'utf8' },
      ).trim()
    } catch {
      return 'ffmpeg'
    }
  })()
export const PROBE = process.env.FFPROBE || 'ffprobe'
export const fps = 60
export function probe(file) {
  return JSON.parse(
    execFileSync(PROBE, ['-loglevel', 'error', '-show_streams', '-show_format', '-of', 'json', file], {
      encoding: 'utf8',
    }),
  )
}
export function encode(name, format = 'jpeg') {
  const dest = work + '/' + name + '.mp4'
  const proc = spawn(
    FF,
    [
      '-nostdin',
      '-loglevel',
      'error',
      '-y',
      '-threads',
      '2',
      '-framerate',
      String(fps),
      '-f',
      'image2pipe',
      '-vcodec',
      format === 'png' ? 'png' : 'mjpeg',
      '-i',
      'pipe:0',
      '-an',
      '-vf',
      'scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709:flags=accurate_rnd+full_chroma_int,format=yuv444p',
      '-filter_threads',
      '2',
      '-threads',
      '3',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '11',
      '-g',
      '60',
      '-colorspace',
      'bt709',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      dest,
    ],
    { stdio: ['pipe', 'ignore', 'inherit'] },
  )
  const exit = once(proc, 'close')
  let error
  proc.stdin.on('error', (e) => (error = e))
  return {
    async put(frame) {
      if (error) throw error
      if (!proc.stdin.write(frame)) await once(proc.stdin, 'drain')
    },
    async finish() {
      proc.stdin.end()
      const [code] = await exit
      if (code || error) throw new Error('FFmpeg failed to encode ' + name + ' / ' + (error || code))
      return probe(dest).streams[0]
    },
    stop() {
      proc.stdin.end()
      proc.kill('SIGTERM')
    },
  }
}
