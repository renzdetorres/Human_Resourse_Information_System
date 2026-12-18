# Screen Inventory and Wireframes

Text wireframes show structure, not final visuals. The clickable sample design linked in PLAN.md is the visual reference. Every screen needs four states: **loading, empty, error, loaded**.

## Visual style

- **Theme:** purple accent (`#6d3be0`), white sidebar, light grey page background, rounded cards, deep-purple greeting banner on the dashboard.
- **Status colors:** green = Approved/Active/Hired, orange = Pending/Suspended, red = Rejected/Terminated, grey = Cancelled/Resigned/Converted, purple = informational. Always paired with text, never color alone.
- **Icons:** line icons (Lucide).

## App shell (all logged-in screens)

```
+----------------+---------------------------------------------------+
| [logo]         | Workspace > Page     [bell] (SA) Super Admin  Sign out |
| Employee Core  +---------------------------------------------------+
| HR workspace   |                                                   |
| OVERVIEW       |  page content                                     |
|  Dashboard     |                                                   |
| PEOPLE         |                                                   |
|  Applicants .. |                                                   |
| TIME OFF       |                                                   |
| ADMINISTRATION |                                                   |
| ROADMAP        |                                                   |
| [Connected to  |                                                   |
|  Supabase]     |                                                   |
+----------------+---------------------------------------------------+
```

Sidebar is generated per role (see roles-and-menus.md). Collapses to a hamburger on narrow screens. The mockup adds a yellow "Mock: view as" role switch in the top bar; the real app has none.

---

## 1. Login `/login`  (Public)

Email + password, "Sign in" button, inline error for bad credentials. Uses Supabase Auth. After sign-in, load role then redirect.

```
        +-----------------------+
        |        HRIS           |
        |  Email    [________]  |
        |  Password [________]  |
        |  [      Sign in     ] |
        +-----------------------+
```

## 2. Dashboard `/`  (All, content differs)

```
HR Admin
+----------------------------------------------------------+
| (date)  Good morning, Super.                 [purple banner] |
| Here's what's happening across your people operations today. |
| [Add applicant]                                              |
+----------------------------------------------------------+
+---------------------------+---------------------------+
| [icon] Active employees   | [icon] Applicants in      |
| 39                        |        pipeline  3        |
| 42 total records          | 1 hired, ready to convert |
+---------------------------+---------------------------+
| [icon] Leave awaiting     | [icon] Approved this month|
|        approval  1        | 4 days of leave           |
+---------------------------+---------------------------+
| Leave awaiting approval  [Approve]  | Headcount by dept  |
| Recent activity (from audit log)                         |
+----------------------------------------------------------+
```

- **Supervisor:** team counts, team leave awaiting approval (approve in one click), who is on leave.
- **Employee:** own leave credits (VL / SL / EL remaining), own pending requests, "File leave" button.

Data: counts, pending `leave_requests`, `leave_balances`, `audit_logs` (HR only).

## 3. Applicants `/applicants`  (HR)

```
Applicants                                   [+ Add applicant]
[Search______] [Status v]  
+--------------+----------------+-----------+----------+-------+
| Applicant ID | Name           | Position  | Status   |       |
| APP-2026-001 | Ana Reyes      | Clerk     | Hired    | [..]  |
+--------------+----------------+-----------+----------+-------+
```

Status flow: New, Screening, Interview, Hired, Rejected, Converted. Add/edit in a modal form. Detail page `/applicants/:id` shows info and status history. A **Convert** button appears only when status is Hired.

## 4. Convert to employee `/applicants/:id/convert`  (HR)

Three-step wizard, one database transaction at the end.

```
(1 Verify) --- (2 Assign) --- (3 Confirm)

1 Verify:  read-only applicant details, confirm correct
2 Assign:  Department, Position (filtered by dept), Employment type,
           Supervisor, Hire date, Start date
3 Confirm: summary + "clearance confirmed" checkbox  [Convert]
```

Calls `convert_applicant`. On success show the new Employee ID (`EMP-YYYY-NNNNN`) and link to the profile. A second attempt shows "already converted".

## 5. Employees / My Team `/employees`  (HR, Supervisor)

```
Employees                      [Export CSV] [+ Add direct hire]
[Search____] [Department v] [Status v]
+-------------+-------------+------------+----------+--------+
| Employee ID | Name        | Department | Position | Status |
+-------------+-------------+------------+----------+--------+
```

Supervisor sees title "My Team" and only their reports; no Add button.

## 6. Employee profile `/employees/:id`  (HR edits; others view)

```
Maria Santos   EMP-2026-00003   [Active]      [Edit] [Change assignment] [Change status]
+----------+----------------+-----------------+
| Overview | Leave          | History         |   <- tabs
+----------+----------------+-----------------+
Overview: personal info, department, position, type, supervisor, dates
Leave:    balances per type + this employee's requests
History:  timeline of department/position/type/supervisor/status changes
```

Change status needs a **reason and effective date** (Active, Suspended, Resigned, Terminated, Retired). Calls `change_employment_status`. Employee role sees only their own profile, no action buttons except what rules allow.

## 7. Leave `/leave`, `/leave/new`  (All)

```
Leave requests                              [+ File leave]
[Status v] [Type v]
+---------+----------+-------------+------+--------+---------+
| Request | Employee | Dates       | Days | Status | Actions |
| LV-001  | M. Santos| Dec 21-25   | 4    | Pending| Approve Reject |
+---------+----------+-------------+------+--------+---------+

File leave
  Type [Vacation v]   Start [__]  End [__]   [ ] Half day
  Working days: 4 (weekends and holidays excluded)
  Balance: 15 -> 11 after approval
  [!] Short on credits? Excess is shown as unpaid days (needs HR approval)
  Reason [________]                         [Submit]
```

- Employee: file and cancel own pending requests.
- Supervisor: approve/reject own team. Reject requires a reason.
- HR: all requests; can cancel approved requests before start date (credits return).
- Employees cannot approve their own request. The UI hides the buttons and the database blocks it.
- Calls `file_leave`, `decide_leave`, `cancel_leave`. The working-day count shown in the form is a preview; the database result is authoritative.

### 7b. Leave Calendar `/leave/calendar`  (All)

Company-wide schedule with inline approvals. Layout follows the team's reference screenshot.

```
Leave Calendar                              [CSV] [iCal (.ics)] [Print / PDF]
Company-wide leave schedule, coverage timeline, and inline approvals.
[Month|Week|Team timeline] [All departments v] [All employees v]
[All leave types v] [All active statuses v]   Reasons: HR & approver only
+--------------------------------------------+----------------------+
| December 2026          [Today] < >         | Friday, Dec 18, 2026 |
| SUN MON TUE WED THU FRI SAT                | 0 on leave           |
| 29  30   1   2   3   4   5                 | (people on that day, |
| ... events as colored chips, holiday chip  |  Approve / Reject    |
+--------------------------------------------+  for pending)        |
```

Click a day to list who is on leave. Approved = solid purple chip, pending = light purple, holidays = grey. Leave reasons are visible to HR and the approver only. Week and Team timeline views are planned; the mockup shows Month only.

## 8. Leave balances `/leave-balances`  (HR; Supervisor read-only for team)

```
[Search] [Year v]
+----------+----+----+----+
| Employee | VL | SL | EL |   remaining = entitled + adjusted - used
+----------+----+----+----+
Click a row -> credit history (grants, deductions, adjustments, reversals)
[Adjust credits] -> modal: leave type, amount (+/-), required reason
```

## 9. Reports `/reports`, `/reports/:id`  (HR, Supervisor for team)

Picker of report cards, then a table view with filters, **Export CSV** and **Print**.

Phase 1 (4 reports): Headcount, Leave summary, Applicant pipeline (HR only), Employee movement.
Later (6): Leave balance, Who is on leave, Masterlist, Turnover, Probation due, Audit report.

## 10. Audit trail `/audit`  (HR, read-only)

```
[User v] [Action v] [Table v] [Date from] [Date to]   [Export CSV]
+------------------+--------+--------+--------+-------------------+
| When             | User   | Action | Record | Details (old -> new)|
+------------------+--------+--------+--------+-------------------+
```

No edit or delete controls anywhere. Paginated (server-side).

Color code: Action is a colored badge (Leave decision = purple, Conversion = green, Status change = orange, Credit adjustment = teal). Details show the record ID as a code chip and old → new values as status badges. A legend sits above the filters.

## 11. Setup `/setup/*`  (HR manage; Supervisor view)

Tabs: Departments, Positions, Employment types, Leave types, Holidays. Each is a table with Add/Edit and an **Active toggle** (never delete). Positions belong to one department. Holidays feed the working-day count.

## 11b. User Access `/access`  (HR)

Table of user accounts: user, linked employee, role dropdown (HR Admin / Supervisor / Employee), status, Save. **Invite user** button. In the MVP the HR Admin manages accounts; a System Admin role can take this over later.

## 12. System pages

- **Access denied** (role lacks permission), **Not found**, **Generic error** boundary with "Try again".
- Attendance (Phase 2) and Onboarding (Phase 3): no pages, only greyed-out Roadmap entries with phase badges.

---

## Shared UI building blocks (`components/common`)

`Button`, `Input`, `Select`, `Modal`, `ConfirmDialog`, `DataTable` (sort, pagination, empty state), `StatusBadge` (color + text, never color alone), `Loading`, `EmptyState`, `FormField` (label + error), `Tabs`, `StatCard`, `Toast`.

## Cross-cutting rules

- **Forms:** React Hook Form + Zod; messages next to the field; submit disabled while saving.
- **Dates:** stored `timestamptz`; shown in the local format via `dateHelpers`.
- **Accessibility:** labels on all inputs, keyboard-reachable modals, visible focus, sufficient contrast.
- **Responsive:** tables scroll horizontally on small screens; sidebar collapses.
- **Errors:** database rule failures (e.g. "already converted", "insufficient credits") are shown as readable messages, not raw error text.
