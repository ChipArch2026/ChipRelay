'use strict';
// Reader for the single flattened cell embedded in this build. No external GDS is parsed.
function layoutViewer($,save){
 const data=Uint8Array.from(atob(SKY.gds),c=>c.charCodeAt(0)),b=new DataView(data.buffer);
 const groups=[['井 / 注入','#69819d'],['扩散区','#7fc89a'],['多晶硅','#ff7890'],['局部互连','#dbc078'],['M1','#6ab6ff'],['M2','#57edc3'],['M3','#ffae57'],['接触 / 过孔','#fff4cc'],['端口','#ffffff']];
 const shapes=groups.map(()=>[]),enabled=groups.map(()=>true);
 let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity,layer,dt,points,label;
 for(let i=0;i<data.length;){
  const n=b.getUint16(i),type=b.getUint8(i+2);if(n<4||i+n>data.length)throw Error('无效 GDS 记录');
  if(type===8||type===12){points=[];label=''}
  if(type===13)layer=b.getUint16(i+4);
  if(type===14||type===22)dt=b.getUint16(i+4);
  if(type===16)for(let j=i+4;j<i+n;j+=8){
   const x=b.getInt32(j),y=b.getInt32(j+4);
   minX=Math.min(x,minX);minY=Math.min(y,minY);maxX=Math.max(x,maxX);maxY=Math.max(y,maxY);
   points.push([x,y])
  }
  if(type===25)label=new TextDecoder().decode(data.slice(i+4,i+n)).replaceAll('\0','');
  if(type===17)shapes[label?8:layer>90?0:dt===44?7:layer-64].push({points,label});
  i+=n
 }
 if(shapes.slice(0,8).flat().length!==SKY.doc.polygons||shapes[8].length!==SKY.doc.ports)throw Error('版图数量不符');
 const board=$('gds'),ctx=board.getContext('2d'),w=board.width,h=board.height,dx=maxX-minX,dy=maxY-minY;
 let zoom=1,ox=0,oy=0,drag;
 function paint(){
  const s=Math.min((w-100)/dx,(h-120)/dy)*zoom;
  ctx.clearRect(0,0,w,h);
  for(const [i,layer] of shapes.entries()){
   if(!enabled[i])continue;
   ctx.fillStyle=groups[i][1];ctx.strokeStyle=groups[i][1];ctx.lineWidth=1;
   for(const shape of layer){
    ctx.beginPath();
    for(const [x,y] of shape.points){
     const a=w/2+(x-minX-dx/2)*s+ox,d=h/2-(y-minY-dy/2)*s+oy;
     if(shape.label){
      ctx.globalAlpha=1;ctx.font='bold 22px monospace';ctx.fillStyle='#0b1c26';ctx.fillRect(a-5,d-26,shape.label.length*14+10,32);ctx.fillStyle='#ffffff';ctx.fillText(shape.label,a,d)
     }else ctx.lineTo(a,d)
    }
    if(!shape.label){ctx.globalAlpha=i===7?.83:i===0?.15:.54;ctx.fill();ctx.globalAlpha=.9;ctx.stroke()}
   }
  }
  ctx.globalAlpha=1;ctx.fillStyle='#dbeae8';ctx.font='22px monospace';ctx.fillText((dx/1000).toFixed(2)+' × '+(dy/1000).toFixed(2)+' µm     '+zoom.toFixed(1)+'×',26,h-18)
 }
 for(const [i,[name,color]] of groups.entries()){
  const btn=document.createElement('button');btn.style.setProperty('--color',color);btn.textContent=name;
  btn.setAttribute('aria-pressed','true');btn.onclick=()=>{enabled[i]=!enabled[i];btn.setAttribute('aria-pressed',enabled[i]);paint()};$('layers').append(btn)
 }
 function change(v){const s=Math.max(1,Math.min(10,v));ox*=s/zoom;oy*=s/zoom;zoom=s;if(s===1)ox=oy=0;paint()}
 $('plus').onclick=()=>change(zoom*1.6);$('minus').onclick=()=>change(zoom/1.6);$('reset').onclick=()=>change(1);
 board.onpointerdown=e=>{if(zoom>1){board.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,ox,oy]}};
 board.onlostpointercapture=()=>drag=null;
 board.onpointermove=e=>{if(drag){const k=w/board.getBoundingClientRect().width;ox=drag[2]+(e.clientX-drag[0])*k;oy=drag[3]+(e.clientY-drag[1])*k;paint()}};
 $('download').onclick=()=>save('RELAY8.gds',data);
 const m=SKY.m;
 $('physical').innerHTML='<div>Magic DRC<b>'+m.drc+' 项违规</b></div><div>Netgen LVS<b>唯一匹配</b></div><div>提取寄生<b>'+m.pex.resistors+' R · '+m.pex.capacitors+' C</b></div><div>连通性读回<b>'+SKY.doc.nets+' 网 · '+SKY.doc.pins+' 端</b></div>';
 paint()
}
