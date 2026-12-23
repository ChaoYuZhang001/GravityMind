/** Generate portable documents using the production parser, analyser and serializer. */
import { build } from 'esbuild'
import { mkdir, rm } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
await mkdir('.cache', { recursive: true })
await mkdir('examples', { recursive: true })
const outfile = '.cache/example-files.mjs'
await build({
  stdin: {
    resolveDir: process.cwd(),
    sourcefile: 'build-demos.ts',
    loader: 'ts',
    contents: `
    import {writeFile} from 'node:fs/promises'
    import {toJSON,readJSON} from './src/core/format'
    import {idea,emptyGraph,dist,round2} from './src/core/model'
    import {autoLink} from './src/core/semantics'
    import {sampleStory,stressGraph} from './src/core/samples'
    const write = async (name,g) => {
      const data=toJSON(g)
      const {graph}=readJSON(data)
      await writeFile('examples/'+name+'.gravitymind.json',data)
      console.log(name,graph.nodes.length,graph.edges.length)
    }
    await write('human-ai',sampleStory().at(-1).graph)
    await write('galaxy-2400',stressGraph(2400))
    const group = [
      ['议题','邻里出行',0,-10,11,'blue','orbit',['街区','出行'],'改善接驳的同时，如何控制长期建设成本？'],
      ['交通','地铁通勤',-300,-166,7.2,'teal','target',['街区','交通'],'优先接入轨道站点，观察高峰期换乘时间。'],
      ['单车','共享单车',-512,-259,3,'teal','none',['交通'],'从站点到住宅的最后一公里。'],
      ['公交','公交专线',-513,-62,3,'teal','none',['交通'],'记录晚间平均等候时间。'],
      ['成本','建设成本',300,-166,7.2,'orange','layers',['街区','费用'],'把初始投资和后续运维成本分开。'],
      ['提高','提高项目预算',520,-228,3.8,'orange','none',['费用'],'增加站点覆盖，减少候车时间。'],
      ['降低','降低项目预算',515,42,4,'rose','none',['费用'],'优先利用存量设施。'],
      ['政策','出行信息',-35,218,6.8,'purple','book',['街区','数据'],'怎样将统计数据用于优化班次？'],
      ['共享','开放数据',-251,302,4,'teal','none',['数据'],'开放每个时段的客流统计。'],
      ['个人','保护隐私',199,318,4,'rose','none',['数据'],'保留最少的数据，并控制其可见范围。']
    ]
    const nodes=group.map(([,title,x,y,mass,color,glyph,tags,body],i)=>idea({
      id:'idea'+i,title,x,y,mass,color,glyph,tags,body,charge:i%3===2?-1.3:1.7
    }))
    const draft=autoLink({...emptyGraph('街区出行试验'),nodes})
    // Give this imported example a stable preferred length, so both red lines
    // remain easy to read even when several topics share the same tag.
    const byId=new Map(nodes.map(n=>[n.id,n]))
    const g={...draft,edges:draft.edges.map((e,i)=>({
      ...e,id:'rel'+i,rest:round2(dist(byId.get(e.from),byId.get(e.to))),
      bend:e.kind==='conflict'&&e.from==='idea5'?-.14:.105
    }))}
    await write('neighborhood',g)
  `,
  },
  platform: 'node',
  target: 'node20',
  format: 'esm',
  bundle: true,
  outfile,
})
try {
  await import(pathToFileURL(outfile).href)
} finally {
  await rm(outfile, { force: true })
}
