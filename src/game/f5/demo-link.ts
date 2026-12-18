/** POST-12 direct, encrypted WebRTC data channel. No STUN/TURN or game backend. */
const prefix='UTR12.';
export function encode(s:RTCSessionDescriptionInit){return prefix+btoa(JSON.stringify({type:s.type,sdp:s.sdp}));}
export function decode(s:string,type:'offer'|'answer'):RTCSessionDescriptionInit{
 const code=s.trim();
 if(!code.startsWith(prefix)||code.length>16000)throw Error('Codice Demo non valido');
 const data=JSON.parse(atob(code.slice(prefix.length)));
 if(data?.type!==type||typeof data.sdp!=='string'||!data.sdp.startsWith('v=0'))throw Error('Codice Demo non valido');
 return {type,sdp:data.sdp};
}
export function connection(){return new RTCPeerConnection({iceServers:[]});}
export async function makeCode(p:RTCPeerConnection,type:'offer'|'answer'){
 await p.setLocalDescription(type==='offer'?await p.createOffer():await p.createAnswer());
 if(p.iceGatheringState!=='complete'){
  await new Promise<void>((ok,fail)=>{
   const listener=()=>{if(p.iceGatheringState==='complete'){cleanup();ok();}};
   const timer=setTimeout(()=>{cleanup();fail(Error('Connessione locale non pronta. Riprova sulla stessa rete Wi-Fi.'));},8500);
   const cleanup=()=>{clearTimeout(timer);p.removeEventListener('icegatheringstatechange',listener);};
   p.addEventListener('icegatheringstatechange',listener);listener();
  });
 }
 if(!p.localDescription||!/^a=candidate:/m.test(p.localDescription.sdp))throw Error('Connessione diretta non disponibile su questa rete.');
 return encode(p.localDescription);
}
export function transmit(dc:RTCDataChannel|null,v:unknown){
 if(dc?.readyState==='open'&&dc.bufferedAmount<2000000)dc.send(JSON.stringify(v));
}
export function received(e:MessageEvent,max=1000000):unknown {
 if(typeof e.data!=='string'||e.data.length>max)return null;
 try{return JSON.parse(e.data);}catch{return null;}
}
