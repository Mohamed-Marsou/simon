import type { FrameworkPack } from '../frameworkSchema'
import { ALTIO_PACK } from './altio'
import { BLANK_PACK } from './blank'
import { GENERAL_PACK } from './general'
import { PIPELINE_PACK } from './pipeline'

export { ALTIO_PACK, BLANK_PACK, GENERAL_PACK, PIPELINE_PACK }
export const TEMPLATES: FrameworkPack[] = [ALTIO_PACK, PIPELINE_PACK, GENERAL_PACK, BLANK_PACK]
export const templateById = (id: string | undefined): FrameworkPack => TEMPLATES.find((t) => t.id === id) ?? ALTIO_PACK
