// Skills that shipped with earlier versions. Only used to remove the untouched copies from old workspaces.
import type { FrameworkPack } from '../frameworkSchema'

export const SHIPPED_SKILLS: FrameworkPack['playbooks'] = {
  scout: [
    { name: 'find-prospects', text: '# Find prospects\n\n1. Pick one niche and one city from the ideal client file.\n2. Search for businesses with a weak or missing website. Keep the source link for every fact.\n3. For each: name, what they sell, current site or social, one visible problem, fit score.\n4. Stop at 10. Rank them. Say which 3 are worth a first message.' },
    { name: 'qualify-lead', text: '# Qualify a lead\n\n1. Business: name, city, what they sell, links.\n2. Need in their own words.\n3. Fit: which pack, or custom.\n4. Money signals and red flags.\n5. Up to 3 questions to ask next, in their language.\n6. Verdict: GO, MAYBE or NO, with one line of why.' },
    { name: 'first-message', text: '# Draft the first message\n\nShort, in the lead\'s language (French or Darija for most Moroccan businesses). Name one real thing you saw about their business. Offer the free design. One question at the end. The owner sends it.' }
  ],
  closure: [
    { name: 'discovery', text: '# Discovery\n\nAsk the interview questions one at a time. Write brief.md in under 150 words (client, goal, deadline, budget, what exists, what is needed) and put everything else in brief-full.md. End with the list of what the client must provide.' },
    { name: 'devis', text: '# Write a devis\n\n1. Client and project name, date, validity (14 days).\n2. Phases and deliverables, each with a price from the offer file.\n3. Timeline in working days.\n4. Not included.\n5. Change policy.\n6. Payment: 30% design approved, 30% MVP shown, rest 14 days after live.\n7. Total in MAD. Mark anything assumed.' },
    { name: 'objections', text: '# Objections\n\nList the likely objections (price, trust, time, "my cousin can do it"). Answer each honestly in two sentences. Never pressure; if the lead is a bad fit, say it.' }
  ],
  expand: [
    { name: 'care-plan', text: '# Care plan offer\n\nWhat the client gets, what is a change request, response time, price (P4 is 500 MAD / month, no source code). Only offer it if their site really needs ongoing work.' },
    { name: 'upsell-check', text: '# Upsell check\n\nLook at the delivery summaries. List 3 things that would honestly help the client (V2, booking, SEO, ads). For each: why, rough price, and what happens if they say no. Then pick at most one to raise.' }
  ],
  branding: [
    { name: 'competitors', text: '# Competitors\n\n3 to 5 competitors with links. For each: positioning, strongest thing, weakest thing, what to copy, what to avoid. End with the gap the client can own.' },
    { name: 'mini-brand', text: '# Mini brand\n\nName check (domain, social), palette with contrast pairs (AA), type pairing that supports Arabic if needed, voice in 3 rules, logo direction. Two options and a recommendation. Logo must read at 24px.' },
    { name: 'page-copy', text: '# Page copy\n\nPer page: purpose, headline, sections, call to action. Languages from the brief. [CLIENT TO PROVIDE] for facts you lack. Medical, legal and financial claims need a check.' }
  ],
  dev: [
    { name: 'architecture', text: '# Architecture\n\nPages, data, forms, hosting. Pick the simplest stack for the pack and say why. List what could go wrong and how it would be noticed.' },
    { name: 'frontend', text: '# Front end\n\nMobile first, accessible, fast. Components from the design. Real content only. Test on a phone size and a desktop size.' },
    { name: 'backend-database', text: '# Back end and database\n\nOnly if the project needs it. Validate every input. Never store secrets in the repo. Write migrations. Test the failure cases.' },
    { name: 'hosting', text: '# Hosting\n\nCheck the plan limits before promising: Hostinger Premium is static only; Vercel for Next.js. DNS, HTTPS, redirects, environment variables, a rollback note.' }
  ],
  quality: [
    { name: 'audit', text: '# Audit\n\nRead only. Report: summary, score per area, numbered findings with severity, file and line, evidence, risk, proposed fix. Say what you did not check. Then ask which fixes to apply.' },
    { name: 'launch-checklist', text: '# Launch checklist\n\nNo placeholders left, forms tested, analytics working, sitemap and robots, 404 page, legal pages, backups, domain and HTTPS, handover document, 14 day guarantee date written down.' }
  ],
  content: [
    { name: 'social-post', text: '# Social post\n\nGoal, audience, hook in the first line, one idea, call to action to WhatsApp, language, safe margins for the crop (4:5). Three caption options.' },
    { name: 'blog-article', text: '# Blog article\n\nOne search intent. 4 to 12 minutes of reading. Outline first, then draft. Real sources with links. A clear next step at the end. Image credits for free-licence photos.' }
  ],
  ads: [
    { name: 'campaign-plan', text: '# Campaign plan\n\nObjective, audience, placements, budget per day and total, creatives needed, copy per language, success and stop rules, what to learn.' },
    { name: 'read-results', text: '# Read results\n\nCost per qualified inquiry, not just clicks. Compare with the plan. State what the data can and cannot tell. One next test.' }
  ]
}
