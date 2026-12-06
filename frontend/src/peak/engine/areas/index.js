// The eighteen areas, registered. Importing this module is what fills the registry of
// areas/base.js: each area module registers itself when it loads (so the order of imports, and
// which module happens to be imported first, do not matter).
//
//   AREAS            the eighteen, in display order; each has every face of the Area typedef (base.js)
//   GROUPS           the six groups: body, mind, edge, work, people, self
//   area(id)         one area or null
//   areasIn(group)   a group's areas
//   registerArea(def) fill in (or replace faces of) an area; its `paths` join the schema at once
//   known(person, id) what the engine knows about the person in an area (answers over defaults)
//   playsOf(a, def)  an area's plays for a definition; playById(id); shownFields(id); stepArea(…)
//
// Eight areas wrap what exists (sleep, train, fuel, looks, focus, mood, people, limits) and take
// their plays from the ranked Protocol (plays8.js); ten are written against the interface directly
// (health, learning, comms, ai, career, money, home, community, direction, leisure).
// page.js turns any of them into its page; ../playbook.js ranks every area's plays.
import './sleep.js'
import './train.js'
import './fuel.js'
import './health.js'
import './looks.js'
import './focus.js'
import './mood.js'
import './learning.js'
import './comms.js'
import './ai.js'
import './career.js'
import './money.js'
import './home.js'
import './people.js'
import './community.js'
import './direction.js'
import './leisure.js'
import './limits.js'

export {
  AREAS, GROUPS, AREA_IDS, CORE_IDS, area, areasIn, registerArea, onArea,
  AREA_FIELDS, FIELD_AREA, CORE_FIELD_IDS, AREA_BOUNDS, STEP_DONE, SHOWN_IN,
  known, modelRows, normAnswers, normAreaAnswers, cleanField, cleanModelDef,
  playsOf, allPlays, playById, stepArea, shownFields, areasOnIn, cleanKpi, allKpis,
} from './base.js'
