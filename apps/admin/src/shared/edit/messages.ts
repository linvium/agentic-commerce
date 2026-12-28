import { defineMessage } from '../i18n';

const msg = (key: string, source: string) => defineMessage({ key: `form.edit.${key}`, source });

export const editBlockMessages = {
  unsaved: msg('unsaved', '{count, plural, one {# unsaved change} other {# unsaved changes}}'),
  changes: msg('changes.title', 'Your changes'),
  none: msg('changes.none', 'Nothing changed yet.'),
  undo: msg('changes.undo', 'Undo: {change}'),
  was: msg('was', 'was {value}'),
  decrease: msg('stepper.decrease', 'Decrease: {name}'),
  increase: msg('stepper.increase', 'Increase: {name}'),
};
