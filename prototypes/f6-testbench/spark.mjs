/** Arithmetic budget check only; no SDK and no network. Values supplied by an authorized future run.
 * Monthly downloads must already include other rooms/projects consumers and transport overhead
 * for the database being checked. Logical RTDB operations are not billing units.
 */
export const SPARK_REFERENCE=Object.freeze({
  connections:100, storedBytes:1_000_000_000, monthlyDownloadBytes:10_000_000_000
});
export function checkSpark(samples={},limits=SPARK_REFERENCE){
  const checks=Object.fromEntries(Object.keys(SPARK_REFERENCE).map(key=>{
    const value=samples[key],cap=limits[key];
    return [key,{value:Number.isSafeInteger(value)&&value>=0?value:null,cap,
      state:!Number.isSafeInteger(value)||value<0||!Number.isSafeInteger(cap)||cap<1?'unknown':value>cap?'exceeds':value===cap?'at-limit':'below'}];
  }));
  return {kind:'arithmetic-only-not-certified',complete:Object.values(checks).every(x=>x.state!=='unknown'),checks};
}
