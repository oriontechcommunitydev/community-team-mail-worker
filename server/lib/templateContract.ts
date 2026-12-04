import type { EmailTemplate } from '../../src/lib/types'
import { renderSubject, renderTemplate } from '../../src/lib/templateEngine'

// Observed producer contract, aligned with Task Manager #103 and its SQL triggers.
// Additional active templates still need every placeholder defined in their own content.
export const producerContract: Readonly<Record<string, readonly string[]>> = {
  welcome_member: ['member_name','join_date'],
  task_assigned: ['member_name','task_name','deadline'],
  area_member: ['member_name','area_name'],
  member_area_assigned: ['member_name','area_name'],
  department_member: ['member_name','department_name'],
  project_member: ['member_name','project_name'],
  birthday_personal: ['member_name'],
  birthday_team: ['birthday_person'],
  announcement_general: ['member_name','announcement_title','announcement_description'],
  announcement_member: ['member_name','announcement_title','announcement_body'],
  event_speaker: ['speaker_name','event_name','event_date','event_location'],
  event_staff_member: ['member_name','event_name','event_date','event_location'],
  manual_compose: ['subject','html_content'],
}
export class TemplateContractError extends Error {
  constructor(public readonly code: 'inactive'|'missing_parameter'|'invalid_template'|'invalid_subject') {
    super('Template contract rejected: '+code)
  }
}
export function requiredParameters(template: Pick<EmailTemplate,'template_code'|'subject'|'html_content'>): string[] {
  return [...new Set([...(Object.prototype.hasOwnProperty.call(producerContract,template.template_code) ? producerContract[template.template_code] : []),
    ...[...template.subject.matchAll(/\{\{\s*(\w+)\s*\}\}/g),...template.html_content.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map(m=>m[1])])]
}
export function renderQueueTemplate(template: EmailTemplate, params: unknown) {
  if (!template.is_active) throw new TemplateContractError('inactive')
  if (!params || typeof params!=='object' || Array.isArray(params) || !template.subject.trim() || !template.html_content.trim())
    throw new TemplateContractError('invalid_template')
  const values=params as Record<string,unknown>
  const normalized:Record<string,string>=Object.create(null)
  for(const key of requiredParameters(template)){
    const value=Object.prototype.hasOwnProperty.call(values,key)?values[key]:undefined
    if((typeof value!=='string' && typeof value!=='number') || (typeof value==='number' && !Number.isFinite(value)) || !String(value).trim())
      throw new TemplateContractError('missing_parameter')
    normalized[key]=String(value)
  }
  const subject=renderSubject(template.subject,normalized)
  if(!subject.trim() || /[\r\n\x00]/.test(subject)) throw new TemplateContractError('invalid_subject')
  const html=renderTemplate(template.html_content,normalized)
  if(!html.trim()) throw new TemplateContractError('invalid_template')
  return {subject,html}
}
