import { Studio } from './ui/studio'

const app = new Studio()
void app.start().catch((error) => {
  console.error(error)
  app.report('初始化失败。请使用可运行 JavaScript 的浏览器打开，或刷新重试。', true)
})
