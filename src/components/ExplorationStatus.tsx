import {useEffect,useState} from 'react';
import {useServerFn} from '@tanstack/react-start';
import {getExplorationStatus,retryExplorationAssessment} from '@/lib/exploration/exploration.functions';
import {Button} from '@/components/ui/button';
import {EXPLORATION_OUT_OF_DATE} from '@/lib/exploration/modes';
const isConnectionDrop=(e:unknown)=>/Failed to fetch|NetworkError|Load failed|network connection was lost/i.test(String(e));
export function ExplorationStatus({sessionId,onReady}:{sessionId:string;onReady:(v:boolean)=>void}) {
  const read=useServerFn(getExplorationStatus),retry=useServerFn(retryExplorationAssessment);
  const [retrying,setRetrying]=useState(false);
  const [state,setState]=useState<{outputs:string;job:{status:string;error:string|null}|null;outOfDate:boolean;assessmentVersion:number|null}|null>(null);
  const [retryError,setError]=useState('');
  // A status check that could not reach the server is retried on the next tick; only a real answer from the server is shown, and it clears once a check succeeds.
  const [pollError,setPollError]=useState('');
  const error=retryError||pollError;
  useEffect(()=>{let live=true;const tick=async()=>{try{const r=await read({data:{sessionId}});if(live){setState(r);onReady(r.outputs!=='null'&&!r.outOfDate);}if(live)setPollError('');}catch(e){if(live&&!isConnectionDrop(e))setPollError(String(e));}};void tick();const t=setInterval(()=>void tick(),8000);return()=>{live=false;clearInterval(t);};},[read,sessionId,onReady]);
  return <section className="mt-3 text-sm"><p>Assessment: {state?.job?.status??'pending'}{state?.assessmentVersion?` — saved at run v${state.assessmentVersion}`:''}</p>{state?.outOfDate&&<p role="status" className="mt-2 font-semibold text-text-primary">{EXPLORATION_OUT_OF_DATE}</p>}{(error||state?.job?.error)&&<p role="alert" className="whitespace-pre-wrap break-words text-destructive">{state?.job?.status==='failed'?'The assessment stopped on a platform error, not a judgement on the strategy. ':''}{error||state?.job?.error}</p>}{state?.job?.status==='failed'&&<Button variant="outline" size="sm" className="mt-2" disabled={retrying} onClick={()=>{setRetrying(true);setError('');void retry({data:{sessionId}}).then(()=>setState(p=>p?{...p,job:{status:'queued',error:null}}:p)).catch(e=>setError(isConnectionDrop(e)?'The connection dropped before the restart was confirmed. Wait a few seconds: if the status above does not change to queued or running, click once more.':e instanceof Error?e.message:String(e))).finally(()=>setRetrying(false));}}>{retrying?'Starting…':'Try the assessment again'}</Button>}{state?.outputs&&state.outputs!=='null'&&<details><summary>Saved assessment</summary><pre className="mt-2 whitespace-pre-wrap break-words text-xs">{JSON.stringify(JSON.parse(state.outputs),null,2)}</pre></details>}</section>;
}