"""Local CP-SAT scheduling engine. Reads a prepared problem on stdin.

No network calls. Stdout contains only JSON progress and one final result.
The Node host independently audits the assignment before exposing a proposal.
"""
import json
from pathlib import Path
import sys
import time

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / ".private" / "python-lib"))
from ortools.sat.python import cp_model


def emit(value):
    print(json.dumps(value, ensure_ascii=False), flush=True)


def solve(problem):
    started = time.monotonic()
    if problem["issues"]:
        return {"status": "input_issues", "issues": problem["issues"], "assignments": []}
    model = cp_model.CpModel()
    variables, resource_vars, class_vars = {}, {}, {}
    exclusive_slots, subject_days = {}, {}
    load_day_vars, moved = {}, []
    for bucket in problem["buckets"]:
        options = []
        for pi, placement in enumerate(bucket["placements"]):
            variable = model.new_bool_var(f"b{bucket['id']}_p{pi}")
            variables[(bucket["id"], pi)] = variable
            options.append(variable)
            model.add_hint(variable, int(placement["original"]))
            for resource in placement["resourceIds"]:
                resource_vars.setdefault(resource, []).append(variable)
            for class_slot in placement["classSlots"]:
                class_vars.setdefault(class_slot, []).append(variable)
            for exclusive_slot in placement["exclusiveSlots"]:
                exclusive_slots.setdefault(exclusive_slot, []).append(variable)
            if placement["subjectDay"]:
                subject_days.setdefault(placement["subjectDay"], []).append(variable * bucket["length"])
            load_day_vars.setdefault((bucket["loadId"], placement["day"]), []).append(variable * bucket["length"])
            if not placement["original"]:
                moved.append(variable * bucket["length"] * len(bucket["teacherIds"]))
        model.add(sum(options) == bucket["count"])
    for class_slot in problem["classSlots"]:
        model.add(sum(class_vars.get(class_slot, [])) == 1)
    for terms in exclusive_slots.values():
        if len(terms) > 1:
            model.add_at_most_one(terms)
    for terms in subject_days.values():
        model.add(sum(terms) <= 2)
    for lock in problem["locks"]:
        matches = []
        for bucket in problem["buckets"]:
            if bucket["shiftId"] != lock["shiftId"] or bucket["className"] != lock["className"] or lock["teacherId"] not in bucket["teacherIds"]:
                continue
            for pi, placement in enumerate(bucket["placements"]):
                if placement["day"] == lock["day"] and placement["start"] <= lock["slot"] < placement["start"] + bucket["length"]:
                    matches.append(variables[(bucket["id"], pi)])
        model.add(sum(matches) == 1)
    if problem["settings"]["keepDailyLoads"]:
        for load in problem["plan"]["teachingLoads"]:
            for day, expected in enumerate(load.get("dailyTargets", [0] * 5)):
                model.add(sum(load_day_vars.get((load["id"], day), [])) == expected)
    occupied = []
    for resource in problem["resources"]:
        variable = model.new_bool_var(f"occupied_{resource['id']}")
        model.add(variable == sum(resource_vars.get(resource["id"], [])) + resource["fixed"])
        occupied.append(variable)
    total_gaps, per_person = [], {}
    for timeline in problem["timelines"]:
        ids = timeline["resourceIds"]
        prefix, suffix = [], [None] * len(ids)
        for i, rid in enumerate(ids):
            variable = model.new_bool_var(f"prefix_{rid}")
            model.add_max_equality(variable, [occupied[rid]] + ([prefix[-1]] if i else []))
            prefix.append(variable)
        for i in range(len(ids) - 1, -1, -1):
            rid = ids[i]
            variable = model.new_bool_var(f"suffix_{rid}")
            model.add_max_equality(variable, [occupied[rid]] + ([suffix[i + 1]] if i + 1 < len(ids) else []))
            suffix[i] = variable
        for i in range(1, len(ids) - 1):
            resource = problem["resources"][ids[i]]
            if resource["excluded"]:
                continue
            gap = model.new_bool_var(f"gap_{ids[i]}")
            model.add(gap <= prefix[i - 1])
            model.add(gap <= suffix[i + 1])
            model.add(gap + occupied[ids[i]] <= 1)
            model.add(gap >= prefix[i - 1] + suffix[i + 1] - occupied[ids[i]] - 1)
            term = gap * resource["minutes"]
            total_gaps.append(term)
            per_person.setdefault(timeline["personId"], []).append(term)
    total = model.new_int_var(0, max(1, len(per_person)) * 7200, "gap_minutes")
    model.add(total == sum(total_gaps))
    if problem.get("baselineFeasible"):
        model.add(total <= problem["before"]["gapMinutes"])
    if problem["settings"]["protectTeachers"]:
        for person in problem["before"]["people"]:
            model.add(sum(per_person.get(person["personId"], [])) <= person["gapMinutes"])
    worst = model.new_int_var(0, 7200, "worst_teacher_minutes")
    for terms in per_person.values():
        model.add(worst >= sum(terms))
    move_scale = problem["movableLessons"] + 1
    primary_scale = 7201 * move_scale
    model.minimize(total * primary_scale + worst * move_scale + sum(moved))
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = problem["settings"]["seconds"]
    solver.parameters.num_search_workers = 4
    solver.parameters.random_seed = 42

    class Progress(cp_model.CpSolverSolutionCallback):
        def __init__(self):
            super().__init__()
            self.last = None

        def on_solution_callback(self):
            minutes = self.value(total)
            if self.last != minutes:
                self.last = minutes
                emit({"type": "progress", "gapMinutes": minutes, "elapsedSeconds": round(time.monotonic() - started, 2)})

    emit({"type": "progress", "phase": "search", "variables": len(variables), "elapsedSeconds": round(time.monotonic() - started, 2)})
    status = solver.solve(model, Progress())
    names = {cp_model.OPTIMAL: "optimal", cp_model.FEASIBLE: "feasible", cp_model.INFEASIBLE: "infeasible", cp_model.UNKNOWN: "unknown", cp_model.MODEL_INVALID: "invalid_model"}
    result = {"status": names.get(status, "unknown"), "elapsedSeconds": round(time.monotonic() - started, 2), "assignments": []}
    if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        result["gapMinutes"] = solver.value(total)
        result["worstTeacherMinutes"] = solver.value(worst)
        result["primaryLowerBound"] = max(0, int(solver.best_objective_bound // primary_scale))
        result["primaryOptimal"] = result["gapMinutes"] == 0 or result["primaryLowerBound"] >= result["gapMinutes"]
        result["assignments"] = [{"bucket": key[0], "placement": key[1]} for key, variable in variables.items() if solver.value(variable)]
    return result


if __name__ == "__main__":
    try:
        problem = json.load(sys.stdin)
        emit({"type": "result", "result": solve(problem)})
    except Exception as error:
        emit({"type": "error", "error": str(error)})
        sys.exit(1)
