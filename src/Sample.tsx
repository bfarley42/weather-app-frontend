import { EstimateLabel } from './components/EstimateLabel'

export default function Sample() {
  return <main style={{color:'#18304a',background:'#f4f8fc',margin:'auto',maxWidth:460,padding:'36px 20px',minHeight:'150vh',textAlign:'left',fontFamily:'Inter,system-ui,sans-serif'}}>
    <strong style={{fontSize:13,letterSpacing:1}}>Sample data</strong>
    <h1 style={{fontSize:30}}>Half Moon Bay</h1>
    <p>These examples are for testing. They aren’t live weather reports.</p>
    <section style={{padding:'8px 22px',borderRadius:20,background:'rgba(130,155,190,.13)'}}>
      {[
        ['High','61°F',''],
        ['Low','45°F','Estimated from San Carlos Airport'],
        ['Rain','0.53″','Estimated from San Francisco International Airport'],
        ['Humidity','79%','']
      ].map(([label,value,source]) => <div key={label} style={{display:'flex',alignItems:'center',justifyContent:'space-between',minHeight:72}}>
        <span>{label}</span><span style={{fontSize:22}}>{value}<EstimateLabel source={source}/></span>
      </div>)}
    </section>
    <p>Tap <b>est.</b> beside Rain to see the source. Tap it again to close.</p>
    <p>Try tapping outside the label or scrolling with the source open.</p>
  </main>
}
