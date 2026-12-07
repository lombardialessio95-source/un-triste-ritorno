import {decode,fail,isSuccessor} from './checkpoint.mjs';

// Adapter deterministico locale: nessuna scrittura browser/remota.
export class MemoryArchive {
  #pair;
  constructor(current, previous=null) {
    const a=decode(current), b=previous===null ? null : decode(previous);
    if(b && !isSuccessor(b,a)) fail('LINEAGE');
    this.#pair=[a.bytes,b?.bytes??null];
  }
  snapshot(){return Object.freeze([...this.#pair]);}
  commit(expectedBytes,candidateBytes){
    const candidate=decode(candidateBytes);
    // Compare canonical bytes, not just generation or checkpoint ID.
    const expected=decode(expectedBytes);
    const [current,previous]=this.#pair;
    if(current===candidate.bytes && previous===expected.bytes && isSuccessor(expected,candidate)) return 'already';
    if(current!==expected.bytes) fail('STALE');
    if(!isSuccessor(expected,candidate) || (previous!==null && decode(previous).data.checkpointId===candidate.data.checkpointId)) fail('LINEAGE');
    this.#pair=[candidate.bytes,current];
    return 'committed';
  }
  // Controlled fixture for showing fallback without mutating an archive.
  static inspectCopies(current,previous,expectedCampaignId){
    let checkpoint,slot='current';
    try{checkpoint=decode(current);}
    catch(e){
      if(e.code==='FUTURE' || previous===null) throw e;
      checkpoint=decode(previous);slot='previous';
    }
    if(checkpoint.data.campaignId!==expectedCampaignId) fail('CAMPAIGN');
    return {slot,checkpoint};
  }
}
