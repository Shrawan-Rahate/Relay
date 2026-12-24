import { useEffect, useState } from 'react';
import type { ProjectOverview } from '../../../shared/api-types';
import type { RelayApi } from '../lib/api';
import { ArrowRight } from 'lucide-react';
import type { Project, ProjectRole } from '../../../shared/api-types';
import { Badge, Button } from '../components/ui';
import { roleLabels, type ProjectPage } from '../data/project-ui';
import './live-overview.css';

type Overview = {
  introduction: string;
  action: string;
  destination: ProjectPage;
  sections: { title: string; page:ProjectPage }[];
};

const overviews: Record<ProjectRole, Overview> = {
  REVIEWER: {
    introduction: 'Review answers, identify unresolved knowledge, and prepare the handover.',
    action: 'Review answers', destination: 'reviews',
    sections: [
      { title: 'Pending review queue', page:'reviews' },
      { title: 'Open knowledge gaps', page:'gaps' },
      { title: 'Team members and their roles', page:'project-detail' },
      { title: 'Latest published handover', page:'handover' },
    ],
  },
  OUTGOING: {
    introduction: 'Clarify the source material and help the next team understand what remains unknown.',
    action: 'Answer questions', destination: 'clarifications',
    sections: [
      { title: 'Connected sources', page:'sources' },
      { title: 'Unverified AI claims', page:'intelligence' },
      { title: 'Open clarification questions', page:'clarifications' },
      { title: 'Submitted answers and review status', page:'knowledge' },
    ],
  },
  INCOMING: {
    introduction: 'Read the published handover, distinguish confirmed knowledge from unknowns, and inspect next actions.',
    action: 'Read handover', destination: 'successor',
    sections: [
      { title: 'Latest published handover', page:'successor' },
      { title: 'Confirmed knowledge and unknowns', page:'successor' },
      { title: 'Evidence-backed next actions', page:'successor' },
      { title: 'Acknowledgment status', page:'successor' },
    ],
  },
};

function summaries(data: ProjectOverview) {
  const count=(n:number,label:string)=>n+' '+label+(n===1?'':'s');
  const version = data.version ? 'Version '+data.version : 'No publication yet';
  switch(data.role) {
    case 'REVIEWER': return [count(data.answers,'answer')+' · '+count(data.submissions,'submission'),data.open+' open',count(data.members,'member'),version+' · '+count(data.receipts,'receipt')];
    case 'OUTGOING': return [count(data.sources,'source'),count(data.claims,'claim'),data.open+' open',count(data.answers,'answer')+' · '+count(data.submissions,'submission')+' · '+data.waiting+' awaiting review'];
    case 'INCOMING': return [version,data.confirmed+' confirmed · '+data.unknown+' unknown',count(data.actions,'action'),data.acknowledged?'Acknowledged':data.version?'Awaiting acknowledgment':'No publication yet'];
  }
}
export default function LiveOverview({ project, api, onNavigate }: { api?: RelayApi; project: Project; onNavigate: (page: ProjectPage) => void }) {
  const [data,setData] = useState<ProjectOverview>();
  const [error,setError] = useState(false), [retry,setRetry] = useState(0);
  useEffect(()=>{
    if (!api) return;
    let active=true; setData(undefined); setError(false);
    api.request<ProjectOverview>('/api/projects/'+project.id+'/overview').then(value=>{
      if(value.projectId!==project.id || value.role!==project.role) throw Error();
      if(active) setData(value);
    }).catch(()=>{if(active)setError(true)});
    return ()=>{active=false};
  },[project,api,retry]);
  const values=data && data.projectId===project.id && project.role===data.role ? summaries(data) : undefined;
  const overview = overviews[project.role];
  return <div className="dashboard live-overview">
    <div className="page-heading"><p className="live-overview-eyebrow">Project overview · LIVE</p><h1>{project.name}</h1><p>{project.description || 'No project description provided.'}</p><Badge>Your project role: {roleLabels[project.role]}</Badge></div>
    <section className="handover-banner" aria-labelledby="overview-focus"><div><h2 id="overview-focus">{roleLabels[project.role]} overview</h2><p>{overview.introduction}</p></div><Button variant="primary" onClick={() => onNavigate(overview.destination)}>{overview.action}<ArrowRight size={20} aria-hidden="true" /></Button></section>
    {error && <p role="alert">Could not load project totals. <Button onClick={()=>setRetry(retry+1)}>Retry overview</Button></p>}
    {project.role!=='INCOMING' && <Button onClick={()=>onNavigate('knowledge')}>{project.role==='REVIEWER'?'Review knowledge':'Submit knowledge'}</Button>}
    <div className="live-overview-grid">{overview.sections.map((section, index) => <section className="live-overview-card" key={section.title} aria-labelledby={`overview-section-${index}`}><h2 id={`overview-section-${index}`}>{section.title}</h2><Badge>{values?.[index] ?? (error || !api ? 'Unavailable':'Loading…')}</Badge><p><Button onClick={()=>onNavigate(section.page)}>View {section.title.toLowerCase()}</Button></p></section>)}</div>
  </div>;
}
