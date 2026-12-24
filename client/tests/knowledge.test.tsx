// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,render,screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {RelayApi} from '../src/lib/api';
import LiveKnowledge from '../src/pages/LiveKnowledge';
import LiveOverview from '../src/pages/LiveOverview';
import {ClaimGroups} from '../src/components/LiveClaimEvidence';
import {project,claim,ids,json} from './workflow-fixtures';
afterEach(cleanup);
const props={project,refreshAccess:vi.fn()};
const submission={projectId:project.id,id:ids.doc,claimId:claim.id,text:claim.text,actions:[],evidence:[],reviews:[]};
it('nominates only the original claim ID and leaves the unverified label intact',async()=>{
  const fetcher=vi.fn(async()=>json({submission},201));
  const api=new RelayApi('',fetcher);
  render(<ClaimGroups claims={[claim]} context={{...props,api,fail:vi.fn()}}/>);
  await userEvent.click(screen.getByText('Nominate for verification'));
  await screen.findByText('Submitted for human review');
  expect(screen.getByText('UNVERIFIED')).toBeTruthy();
  expect(fetcher).toHaveBeenCalledWith('/api/projects/'+project.id+'/knowledge',expect.objectContaining({method:'POST',body:JSON.stringify({claimId:claim.id})}));
});
it('submits manual testimony with explicit action details',async()=>{
  let sent;
  const api=new RelayApi('',async(_,init)=>{
    if(init?.method==='POST'){sent=JSON.parse(String(init.body));return json({submission:{...submission,...sent}},201)}
    return json({submissions:[],nextCursor:null});
  });
  render(<LiveKnowledge {...props} project={{...project,role:'OUTGOING'}} api={api}/>);
  await screen.findByText('No submissions yet.');
  await userEvent.click(screen.getByText('Submit knowledge'));
  await userEvent.type(screen.getByLabelText('Knowledge'),'Run backups');
  await userEvent.type(screen.getByLabelText('Next action (optional)'),'Test restore');
  await userEvent.click(screen.getByText('Send for review'));
  await screen.findByText('Submitted for human review.');
  expect(sent).toEqual({text:'Run backups',evidence:[],actions:[{text:'Test restore'}]});
});
it('requires review confirmation and hides the queue from incoming members',async()=>{
  const fetcher=vi.fn<typeof fetch>(async(_,init)=>init?.method==='POST'?
    json({review:{submissionId:submission.id,projectId:project.id,action:'APPROVE'}},201):json({submissions:[submission],nextCursor:null}));
  const api=new RelayApi('',fetcher);
  const view=render(<LiveKnowledge {...props} api={api}/>);
  await userEvent.click(await screen.findByText('Review submission'));
  await userEvent.click(screen.getByText('Record decision'));
  expect(fetcher).toHaveBeenCalledTimes(1);
  await userEvent.click(screen.getByRole('checkbox',{name:/I checked/}));
  await userEvent.click(screen.getByText('Record decision'));
  await screen.findByText('Decision recorded.');
  view.rerender(<LiveKnowledge {...props} api={api} project={{...project,role:'INCOMING'}}/>);
  expect(screen.queryByText(claim.text)).toBeNull();
});
it('loads real project totals and rejects a role mismatch',async()=>{
  const api=new RelayApi('',async()=>json({projectId:project.id,role:'REVIEWER',answers:3,submissions:7,members:5,open:2,version:2,receipts:1}));
  const view=render(<LiveOverview project={project} api={api} onNavigate={vi.fn()}/>);
  await screen.findByText('3 answers · 7 submissions');
  view.rerender(<LiveOverview project={{...project,role:'INCOMING'}} api={api} onNavigate={vi.fn()}/>);
  await screen.findByRole('alert');
  expect(screen.queryByText('3 answers · 7 submissions')).toBeNull();
});
