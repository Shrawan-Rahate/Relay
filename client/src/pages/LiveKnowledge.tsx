import {useEffect, useRef, useState, type FormEvent} from 'react';
import type {Submission, ReviewAction} from '../../../shared/api-types';
import {Button, Badge} from '../components/ui';
import {LiveWorkflowBoundary, WorkflowError, useWorkflowTicket, type WorkflowContext, type WorkflowProps} from '../components/LiveWorkflow';
import AnswerEvidenceEditor, {type EvidenceDraft} from '../components/AnswerEvidenceEditor';
import {EvidenceList} from './LiveHandovers';
import './knowledge.css';

export default function LiveKnowledge(props: WorkflowProps) {
  if(props.project.role==='INCOMING') return <p>Access restricted</p>;
  return <LiveWorkflowBoundary {...props}>{context=><Workspace context={context}/>}</LiveWorkflowBoundary>;
}
const root=(context: WorkflowContext)=>'/api/projects/'+context.project.id+'/knowledge';
function Workspace({context}:{context:WorkflowContext}){
  const [rows,setRows]=useState<Submission[]>([]),[loading,setLoading]=useState(true);
  const [error,setError]=useState(''),[success,setSuccess]=useState(''),[revision,setRevision]=useState(0);
  const [pages,setPages]=useState<string[]>(['']),[next,setNext]=useState<string|null>(null);
  const cursor=pages[pages.length-1];
  const reviewer=context.project.role==='REVIEWER';
  const [expanded,setExpanded]=useState(''),[writing,setWriting]=useState(false);
  const [pendingOnly,setPendingOnly]=useState(reviewer);
  const refresh=()=>{setPages(['']);setRevision(n=>n+1)};
  useEffect(()=>{
    let active=true;
    setLoading(true);setRows([]);setNext(null);setError('');
    context.api.request<{submissions:Submission[];nextCursor:string|null}>(root(context)+'?'+new URLSearchParams({...(cursor?{cursor}:{}),...(pendingOnly?{pending:'true'}:{})}))
      .then(data=>{
        if(!Array.isArray(data.submissions)||data.submissions.some(s=>s.projectId!==context.project.id||!Array.isArray(s.reviews)||!Array.isArray(s.evidence)||!Array.isArray(s.actions))) throw Error();
        if(active){setRows(data.submissions);setNext(data.nextCursor)}
      }).catch(err=>{if(active)context.fail(err,setError)}).finally(()=>{if(active)setLoading(false)});
    return ()=>{active=false};
  },[cursor,revision,pendingOnly]);
  const saved=(message:string)=>{setSuccess(message);setExpanded('');setWriting(false);refresh()};
  return <div className="feature-page live-workflow knowledge">
    <div className="page-heading"><h1>Knowledge verification</h1><p>{context.project.name} · {reviewer?'Reviewer':'Outgoing'}</p></div>
    <p>Nominate an exact quote in AI Intelligence or submit what you know here. A person must review each submission before publication.</p>
    <Button variant="primary" aria-expanded={writing} onClick={()=>setWriting(!writing)}>Submit knowledge</Button>
    {writing&&<Editor context={context} saved={saved}/>}
    <h2>{reviewer?'Review submissions':'My submissions'}</h2>
    {reviewer&&<label><input type="checkbox" checked={pendingOnly} onChange={event=>{setPendingOnly(event.target.checked);refresh()}}/> Only pending and deferred</label>}
    <Button onClick={refresh} disabled={loading}>Refresh submissions</Button>
    {success && <p role="status">{success}</p>}
    {loading?<p role="status">Loading submissions…</p>:error?<WorkflowError message={error} retry={refresh}/>:!rows.length?<p>{pendingOnly?'No submissions awaiting review.':'No submissions yet.'}</p>:rows.map(row=>{
      const last=row.reviews[0], pending=!last||last.action==='DEFER';
      return <article className="workflow-detail" key={row.id}>
        <Badge>{last?.action??'Pending review'}</Badge> <Badge>{row.claimId?'Nominated claim':row.evidence.length?'Source attached':'Human attestation'}</Badge>
        <p className="preserve-text">{row.text}</p>
        {last?.correctedText && <p>Reviewed correction — {last.correctedText}</p>}
        {last?.reason && reviewer && <p>Reviewer note — {last.reason}</p>}
        <EvidenceList context={context} evidence={last?.action==='EDIT'&&last.evidence?last.evidence:row.evidence}/>
        {row.actions.map((a,index)=><p key={index}>Next action — {[a.text,a.owner,a.due].filter(Boolean).join(' · ')}</p>)}
        {reviewer && pending && <><Button aria-expanded={expanded===row.id} onClick={()=>setExpanded(expanded===row.id?'':row.id)}>Review submission</Button>
          {expanded===row.id&&<Editor context={context} item={row} saved={saved}/>}</>}
      </article>;
    })}
    <div className="workflow-actions"><Button disabled={pages.length===1||loading} onClick={()=>setPages(p=>p.slice(0,-1))}>Previous submissions</Button>
    <Button disabled={!next||loading} onClick={()=>next&&setPages(p=>[...p,next])}>More submissions</Button></div>
  </div>;
}
function Editor({context,item,saved}:{context:WorkflowContext;item?:Submission;saved:(message:string)=>void}){
  const [action,setAction]=useState<ReviewAction>('APPROVE'),[text,setText]=useState(item?.text??'');
  const [reason,setReason]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [rows,setRows]=useState<EvidenceDraft[]>([]),counter=useRef(0),ticket=useWorkflowTicket();
  const writing=!item||action==='EDIT';
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault(); if(busy)return;
    const form=new FormData(event.currentTarget);
    const field=(name:string)=>String(form.get(name)??'').trim();
    const task=field('task'),owner=field('owner'),due=field('due');
    if(!task && (owner||due))return setError('Describe the next action first.');
    if(writing && (!text.trim()||rows.some(r=>!r.document||!r.quote.trim()||!r.document.content.includes(r.quote))))return setError('Enter knowledge and check every exact quote.');
    if(item && action==='EDIT' && item.evidence.length && !rows.length)return setError('Reattach evidence for the corrected text.');
    const evidence=rows.map(r=>({documentId:r.document?.id,quote:r.quote}));
    const body=!item?{text,evidence,actions:task?[{text:task,owner:owner||undefined,due:due||undefined}]:[]}:
      action==='EDIT'?{action,correctedText:text,evidence}:action==='APPROVE'?{action}:{action,reason};
    setBusy(true);setError('');const active=ticket(),element=event.currentTarget;
    try{
      const result=await context.api.request<{review?:{submissionId:string;action:string;projectId:string};submission?:Submission}>(root(context)+(item?'/'+item.id+'/review':''),{method:'POST',body:JSON.stringify(body)});
      if(item ? result.review?.submissionId!==item.id||result.review.action!==action||result.review.projectId!==context.project.id :
        result.submission?.projectId!==context.project.id||result.submission.text!==text) throw Error();
      if(active()){element.reset();setRows([]);setText('');saved(item?'Decision recorded.':'Submitted for human review.')}
    }catch(err){if(active())context.fail(err,setError)}
    finally{if(active())setBusy(false)}
  }
  return <form onSubmit={submit}><fieldset disabled={busy}>
    {item&&<label>Decision<select className="text-input" value={action} onChange={e=>setAction(e.target.value as ReviewAction)}>{['APPROVE','EDIT','REJECT','DEFER'].map(a=><option key={a}>{a}</option>)}</select></label>}
    {writing?<><label>{item?'Corrected knowledge':'Knowledge'}<textarea required className="text-input" rows={4} maxLength={10000} value={text} onChange={e=>setText(e.target.value)}/></label>
      <p>{item?.evidence.length?'Select fresh quotes that support this edit.':'Without evidence this will be a human attestation.'}</p>
      {rows.length>0 && <AnswerEvidenceEditor context={context} rows={rows} disabled={busy}
        update={(key,patch)=>setRows(all=>all.map(r=>r.key===key?{...r,...patch}:r))} remove={key=>setRows(all=>all.filter(r=>r.key!==key))}/>}
      <Button type="button" disabled={rows.length>=10} onClick={()=>setRows([...rows,{key:++counter.current,document:null,quote:''}])}>Attach evidence</Button>
    </>:action!=='APPROVE'&&<label>Private reason<textarea className="text-input" required maxLength={5000} value={reason} onChange={e=>setReason(e.target.value)}/></label>}
    {!item&&<><label>Next action (optional)<input className="text-input" name="task" maxLength={500}/></label>
      <label>Owner (optional)<input name="owner" className="text-input" maxLength={100}/></label>
      <label>Due date (optional)<input name="due" className="text-input" type="date"/></label></>}
    {item && (action==='EDIT'||action==='APPROVE')&&<label><input type="checkbox" key={action} required/> I checked the wording, attached evidence and any actions.</label>}
    <Button variant="primary" type="submit">{busy?'Saving…':item?'Record decision':'Send for review'}</Button>
  </fieldset><WorkflowError message={error}/></form>;
}
