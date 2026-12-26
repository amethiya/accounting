import { FOREIGN_STATE_CODE } from '../masters/indian-states.js';
import { stateCodeShape } from '../masters/parties.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/** Goods on an e-way bill start and end inside India. */
export const indianStateCode = stateCodeShape.refine((v) => v !== FOREIGN_STATE_CODE, VALIDATION_CODES.STATE_CODE_INVALID);
