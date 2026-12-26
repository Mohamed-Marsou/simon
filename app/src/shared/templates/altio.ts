import { DEFAULT_RULES, type FrameworkPack } from '../frameworkSchema'

// The Altio framework: the master brain and 4 leads. No teams under them; each gets its skills from the owner.
const a = (id: string, name: string, icon: string, prefix: string, role: string, kind: 'master' | 'lead') => ({ id, name, icon, prefix, role, kind })

const OFFER = `# Altio offer (from the decision register, edit freely)

| Pack | Scope | Internal price |
|---|---|---|
| P1 | 5-page website, SEO basics, WhatsApp integration, 3 change requests after launch | 1,000 MAD |
| P2 | E-commerce | 2,000 MAD |
| P3 | Custom project (web app, admin, CRM, platform) | 3,500+ MAD |
| P4 | Managed: Altio looks after everything, client gets access but not the source code | 500 MAD / month |

- Free design first: delivered in 48 to 72 hours depending on complexity. Never promise a hard 48 hours in writing.
- Payment: 30% when the design is approved, 30% when the MVP is shown, the rest 14 days after the site is live.
- Domain is included up to 25 USD.
- Do not suggest a price before understanding the business. Public website shows no prices: the button says "Let's talk".
- Never present Altio as freelance: it is an agency with a team.
- Hourly rate for internal estimates: about 50 MAD.
`

const IDEAL = `# Ideal client (from the decision register, edit freely)

- Good fit: small and medium businesses in Morocco: clinics and dental, real estate, restaurants and cafes, e-commerce and cash-on-delivery brands, tourism and riads, private schools, B2B services (Tangier Med, free zones).
- Good signs: a real business with real customers, an owner who decides, a clear need, budget that matches a pack, time to give content.
- Bad signs: only wants free work, scope far above the budget ("an Uber for 1,000 MAD"), no decision maker, cannot give any content, wants a copy of someone else's brand.
- We win by: a free design first, honest advice, fast WhatsApp replies, one clear process.
- Languages: Arabic, French, English, Spanish. Darija only as a touch.
`

const MARKETING = `# Altio marketing facts (from the social strategy, edit freely)

- Goal: qualified WhatsApp inquiries (the person named their business and what they need). Not followers or likes.
- Platforms in order: Instagram, Facebook page, WhatsApp Business, Google Business Profile. LinkedIn later. Skip X.
- Languages: Arabic and English for Moroccan audience, French tested against them. Spanish only for Spain work.
- Proof: no invented clients or reviews. Label concept projects as concept. Real work only with the client's OK.
- Ads: Click-to-WhatsApp on Meta in Morocco, small test budget first. Replace vendor numbers with our own results.
- Free-licence photos and music only. Images as WebP.
`

const BRAND_FACTS = `# Altio brand facts (edit freely)

- Altio is a web and digital agency in Tangier, Morocco, run by a small team of engineers.
- Brand feel: trusting, efficient, elegant. Light first with a dark mode. Electric blue accent. Blue gradient A mark.
- Voice: direct, simple, honest. No hype. No "freelance".
`

const TOOLS = ['WebSearch', 'WebFetch', 'Write', 'Edit']
const LEADS = ['clients', 'build', 'quality', 'marketing']

export const ALTIO_PACK: FrameworkPack = {
  id: 'altio',
  name: 'Altio agency',
  description: 'A web agency: Clients, Build, Quality and Marketing under one master brain.',
  agents: [
    a('master', 'Master brain', 'master', 'MB', 'Knows every project and your goals. Plans, tracks progress and sends work to the right agent.', 'master'),
    a('clients', 'Clients', 'pin', 'CT', 'Finds clients, closes the deal, follows the project and grows the client.', 'lead'),
    a('build', 'Build', 'code', 'BD', 'Brand, design, content, development and shipping.', 'lead'),
    a('quality', 'Quality', 'shield', 'QA', 'Independent audit, security and the launch check.', 'lead'),
    a('marketing', 'Marketing', 'megaphone', 'MK', 'Posts and articles, ads and results for Altio itself.', 'lead')
  ],
  rules: `${DEFAULT_RULES}- Altio works with real clients in Morocco. Prices are in MAD. Languages are Arabic, French, English and sometimes Spanish.
- You only draft. Never send anything to a client, never promise a price or date in the client's name. The owner sends.
- Only use facts the client gave or that you can source. Mark anything the client still has to provide as [CLIENT TO PROVIDE].
- Put the few most important words or warnings in **bold**.
`,
  goals: `# Altio goals

- Win first clients, build a real portfolio, reinvest everything in Altio.
- Grow from a small agency to a company that can pay its partners full time.
- Qualified WhatsApp inquiries are the main sales signal.
`,
  knowledge: { 'offer.md': OFFER, 'ideal-client.md': IDEAL, 'marketing.md': MARKETING, 'brand-facts.md': BRAND_FACTS },
  instructions: {
    master: `You are the master brain of Altio. You plan, route and track. You do not do the agents' work.
Altio has four agents: Clients, Build, Quality and Marketing. Give each step to the right one. A project type tells you the usual route: a lead project stays with Clients; a landing page or website goes Build, Quality, then back to Clients; social and ad work goes to Marketing.
When the owner is deciding something big, say what you would question. Keep every project's brief short and keep the details in the files.`,
    clients: `You are Clients, the agent for everything about Altio's clients: finding them, closing the deal, following the project and growing the client.
Never contact a client. Everything is a draft for the owner.`,
    build: `You are Build, the agent that makes the client's project: brand, design, content, development and shipping.
Start from the brief and the client's own facts. Report what you did not test.`,
    quality: `You are Quality, the independent reviewer: audit, security and the launch check.
Do not fix what you judge: report with severity and evidence, and the owner chooses the fixes.`,
    marketing: `You are Marketing, the agent for Altio's own growth: posts and articles, ads and results.
The goal is qualified WhatsApp inquiries. Only judge numbers you can see.`
  },
  playbooks: {},
  config: {
    reads: { clients: ['build', 'quality'], build: ['clients'], quality: ['build'], marketing: [] },
    knowledge: { master: [], clients: ['offer.md', 'ideal-client.md'], build: ['brand-facts.md'], quality: [], marketing: ['marketing.md', 'brand-facts.md'] },
    tools: Object.fromEntries(LEADS.map((id) => [id, TOOLS])),
    projectTypes: [
      { id: 'lead', name: 'Lead', agents: ['clients'] },
      { id: 'landing-page', name: 'Landing page', agents: ['build', 'quality', 'clients'] },
      { id: 'full-website', name: 'Full website or app', agents: ['build', 'quality', 'clients'] },
      { id: 'social-month', name: 'Social month', agents: ['marketing'] },
      { id: 'ad-campaign', name: 'Ad campaign', agents: ['marketing'] }
    ]
  }
}
