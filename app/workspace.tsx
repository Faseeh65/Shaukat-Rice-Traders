import { Fragment } from 'react'
import type { View } from './model'
import { Hidden } from './shell'
import { Field, Form, Grid, Select } from './_training/forms'
import { Catalogue } from './_training/catalogue'
import { Accounts, Reports, Purchasing, Stock } from './_training/operations'
type Props = { v: View }

function Customers({ v }: Props) {
  return (
    <>
      <Grid title="Lead stages" head="Stage|Enquiries" rows={v.stages} cols="stage total" />
      <p>
        Owner follow-ups · Dates in UTC · No messages are sent. Link verified test orders in{' '}
        <a href="/admin">Operations</a>.
      </p>
      {v.leads.map((l) => (
        <Fragment key={l.id}>
          {l.sender && (
            <p>
              <strong>
                {l.sender} · {l.purpose}
              </strong>
              <br />
              {l.message}
            </p>
          )}
          <h3>
            {l.topic} · {l.stage || 'New'} · {String(l.id).slice(0, 8)}
          </h3>
          <details>
            <summary>WhatsApp consent · {l.consent || 'Unknown'}</summary>
            <p>Record a synthetic decision only. This does not enable messaging.</p>
            <Form
              v={v}
              action="consent"
              label="Record consent decision"
              fields={{ lead: l.id, revision: l.consent_revision || 0 }}
              reason="Source and evidence"
            >
              <label>
                Decision
                <select name="choice" required>
                  <option value="">Choose</option>
                  <option>Withdrawn</option>
                  <option>Granted</option>
                </select>
              </label>
            </Form>
          </details>
          {l.due && (
            <strong>
              {String(l.due) < v.today ? 'Overdue' : 'Follow up'} · {l.due} · {l.assignee}
            </strong>
          )}
          {!!l.due && v.assignees.some(a => a.id !== l.assignee) && (
            <details>
              <summary>Reassign follow-up</summary>
              <Form v={v} action="assign" label="Assign follow-up" fields={{lead:l.id,revision:l.source}} reason="Assignment reason">
                <Select name="assignee" label="Assigned to" values={v.assignees.filter(a => a.id !== l.assignee).map(a => String(a.id))}/>
              </Form>
            </details>
          )}
          <Form
            v={v}
            action="follow"
            label="Save activity"
            fields={{ lead: l.id, revision: l.source || 0 }}
            reason="Note or reason"
          >
            <Select
              name="stage"
              label="Stage"
              values={['New', 'Qualified', 'Discussion', 'Won', 'Lost']}
              value={l.stage}
            />
            <Field name="due" label="Next date if open" type="date" value={l.due} />
          </Form>
        </Fragment>
      ))}
      {!v.leads.length && <p>No enquiries yet.</p>}
      <Grid
        title="Consent history"
        head="UTC|Lead|Decision|Recorded by"
        rows={v.decisions}
        cols="created lead choice actor"
      />
      <Grid
        title="Follow-up history"
          head="Lead|Assigned to|Stage|Next date|Note"
        rows={v.activity}
        cols="lead assignee stage due note"
      />
      <Grid
        title="Linked customer orders"
        head="Customer|Order|Placed UTC|Total|Receivable"
        rows={v.history}
        cols="customer ref placed total due"
      />
    </>
  )
}
function Settings({ v }: Props) {
  const fields: [string, string, number][] = [
    ['headline', 'Headline', 24],
    ['accent', 'Italic line', 26],
    ['intro', 'Introduction', 125],
    ['about', 'About us', 650],
    ['policies', 'Order policies', 650],
  ]
  return (
    <>
      <h2>Homepage and policies</h2>
      <form method="post" action="/admin/settings" className="settings">
        <Hidden fields={{ csrf: v.csrf, revision: v.display!.revision }} />
        {fields.map(([key, label, limit]) => (
          <label key={key}>
            {label}
            <textarea
              name={key}
              rows={limit < 200 ? 2 : 4}
              maxLength={limit}
              required
              defaultValue={v.display![key]}
            />
          </label>
        ))}
        <button>Update demo storefront</button>
      </form>
      <a href="/admin/catalogue#delivery">Manage delivery areas and fees</a>
      {!v.samples && <Form action="/admin/install" label="Load demo collection" v={v} />}
    </>
  )
}
export function Workspace({ v }: Props) {
  switch (v.section) {
    case 'catalogue':
      return <Catalogue v={v} />
    case 'stock':
      return <Stock v={v} />
    case 'purchasing':
      return <Purchasing v={v} />
    case 'accounts':
      return <Accounts v={v} />
    case 'reports':
      return <Reports v={v} />
    case 'customers':
      return <Customers v={v} />
    case 'settings':
      return <Settings v={v} />
    case 'activity':
      return (
        <>
          {!!v.alerts.length && (
            <Grid
              title="Recent access alerts"
              head="UTC|Actor|Outcome|Surface"
              rows={v.alerts}
              cols="created actor action surface"
            />
          )}
          <form>
            <label>
              Action or reference
              <input type="search" name="q" defaultValue={v.q} />
            </label>
            <button>Filter</button>
          </form>
          <Grid
            title="Latest 150 events"
            head="ID|UTC|Actor|Action|Reference"
            rows={v.audit}
            cols="seq created actor action subject"
          />
        </>
      )
    case 'prices':
      return (
        <>
          <p>
            {v.currency} · {v.preview.changes.length} price changes · {v.preview.reason}
          </p>
          <Grid
            title="Proposed unit prices"
            head="SKU|Name|Current|New"
            rows={v.preview.changes}
            cols="sku name old price"
          />
          <Form
            action="/admin/prices/apply"
            v={v}
            fields={{ batch: v.preview.batch, digest: v.preview.digest }}
            label="Apply reviewed prices"
          >
            <a href="/admin/catalogue">Cancel</a>
          </Form>
        </>
      )
    case 'issued':
      return (
        <>
          <p>This test code is visible once. It expires after 15 minutes.</p>
          <code>{v.issued}</code>
          <p>
            Use a separate private window at <a href="/team">Team sign in</a>.
          </p>
        </>
      )
    case 'team':
      return (
        <>
          <p>
            Give a test staff member read-only access to one queue. Reissuing or disabling access revokes
            their previous session.
          </p>
          <form action="/admin/team" method="post">
            <Hidden fields={{ csrf: v.csrf }} />
            <label>
              Sample staff ID
              <input name="member" minLength={3} maxLength={31} required />
            </label>
            <Select name="role" label="Role" values={v.team_roles} />
            <button name="action" value="issue">
              Issue access code
            </button>
          </form>
          {v.members.map((m) => (
            <form key={m.id} action="/admin/team" method="post">
              <Hidden fields={{ csrf: v.csrf, member: m.id, role: m.role }} />
              {m.id} · {m.role} · {m.active ? 'Active' : 'Disabled'}
              {!!m.active && (
                <button name="action" value="disable">
                  Disable
                </button>
              )}
            </form>
          ))}
        </>
      )
    default:
      throw Error('Unknown workspace')
  }
}
