import {prepareGeneration,auditGeneration,assignmentsFromReference} from './generation-model.js';

export function canOpenReferenceProposal(workspace) {
  return workspace.draft.seedVersion==='school-2026-v2'&&
    !workspace.referenceProposalOpened&&!workspace.generationReport&&
    JSON.stringify(workspace.draft)===JSON.stringify(workspace.baseline);
}

export function openReferenceProposal(workspace,initial) {
  if(!canOpenReferenceProposal(workspace)||initial?.version!==1||!initial.placements)return workspace;
  const problem=prepareGeneration(workspace.draft,{protectTeachers:true});
  if(problem.issues.length||!problem.baselineFeasible)return workspace;
  try{
    const {plan,after}=auditGeneration(problem,assignmentsFromReference(problem,initial.placements));
    if(after.gapMinutes>=problem.before.gapMinutes)return workspace;
    return {
      ...workspace,
      draft:plan,
      referenceProposalOpened:true,
      generationReport:{
        before:problem.before,after,status:'feasible',settings:problem.settings,
        source:'published-reference',signature:JSON.stringify(plan)
      }
    };
  }catch{
    return workspace;
  }
}
