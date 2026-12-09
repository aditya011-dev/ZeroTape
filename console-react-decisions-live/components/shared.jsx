// Shared bits for the console sections — the small pieces every seat
// reuses. Same class names as the prototype, so Console.css styles them
// exactly as before. Plain words only, no endpoint names on screen.

import React from 'react'

// One short line at the top of a section: what it is, why it matters,
// what to do next. Same pattern everywhere.
export function UxIntro({ title, children }) {
  return (
    <div className="ux-intro">
      <h2>{title}</h2>
      <p>{children}</p>
    </div>
  )
}

export function Card({ children, className }) {
  return <div className={className ? `card ${className}` : 'card'}>{children}</div>
}

// A tag: <span className="tag warn">Waiting</span>. cls: '', 'good',
// 'warn', 'urgent', 'sky', 'green'.
export function Tag({ cls, children }) {
  return <span className={cls ? `tag ${cls}` : 'tag'}>{children}</span>
}

// One row: bold title, grey detail lines, tag + buttons on the right.
// Matches the prototype's .rowline exactly.
export function Rowline({ title, metas, tag, tagCls, children }) {
  return (
    <div className="rowline">
      <div className="grow">
        <b>{title}</b>
        {(metas || []).map((m, i) => (
          <div className="meta" key={i}>{m}</div>
        ))}
      </div>
      {tag !== undefined && tag !== null && <Tag cls={tagCls}>{tag}</Tag>}
      {children}
    </div>
  )
}

// A notice line: hidden until it has text, exactly like the prototype's
// .notice.show pattern.
export function Notice({ text }) {
  return (
    <div className={text ? 'notice show' : 'notice'} role="status">
      {text || ''}
    </div>
  )
}

// The count cell on a menu row: a small light cell with just the number
// inside it. No words, no dot. Colour follows importance via tone:
// 'urgent' = light pink, 'wait' = light amber, 'info' = light blue,
// anything else = light green (good/ready). Hidden at zero.
export function CountCell({ value, tone }) {
  if (!value || value <= 0) return null
  const cls = tone === 'urgent' ? 'cnt cnt-urgent' : tone === 'wait' ? 'cnt cnt-wait' : tone === 'info' ? 'cnt cnt-info' : 'cnt'
  return <span className={cls}>{value}</span>
}

// The five-stage lifecycle glossary, shared by Decisions and Requests.
export function Glossary() {
  return (
    <div className="glossary">
      <div><b>Proposed</b><span>Someone asked.</span></div>
      <div><b>Objected</b><span>Someone disagreed.</span></div>
      <div><b>Countered</b><span>A better offer was made.</span></div>
      <div><b>Voting</b><span>The seats vote.</span></div>
      <div><b>Done</b><span>Final — saved in the record.</span></div>
    </div>
  )
}

// A form field: label + input/select/textarea + short help line.
export function Field({ label, htmlFor, help, children }) {
  return (
    <div style={{ marginBottom: 10 }}>
      <label className="flabel" htmlFor={htmlFor}>{label}</label>
      {children}
      {help && <p className="field-help">{help}</p>}
    </div>
  )
}
