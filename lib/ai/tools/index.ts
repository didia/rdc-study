import {actTools} from './act';
import {contentTools} from './content';
import {proposeTools} from './propose';
import {readTools} from './read';

export const TOOLS = [...readTools, ...proposeTools, ...actTools, ...contentTools];
