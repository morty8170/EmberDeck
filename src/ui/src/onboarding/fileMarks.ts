// The late part of Recovery.tsx for a profile from a file, a file of its own for the same reason as shell/agreeing.ts.
import { markImportedActions as mark } from "../importMarks";
import { withoutPerson } from "../profileShare";
import type { Profile } from "../types";
export const markImportedActions = (profile: Profile): Profile => mark(withoutPerson(profile));
