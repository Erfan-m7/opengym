// Inline markup written by the engine (<b>, <i>, <span class>) rendered as HTML.
//
// Trust rule: `html` must be a string the engine built itself, with every piece of user-entered or
// fetched text inside it already passed through esc(). Never hand it raw user input, a model reply
// or anything read from the network; render those as plain text children instead.
export default function Rich({ html, as = 'span', className }) {
  const Tag = as
  return <Tag className={className} dangerouslySetInnerHTML={{ __html: html }} />
}
