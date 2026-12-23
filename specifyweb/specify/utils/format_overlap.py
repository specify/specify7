"""Isolated overlap check. Even short regexes can produce exponentially many states."""

import json
from itertools import combinations
import resource
import sys

import interegular


def _expansion_size(node) -> int:
    # Interegular expands the base before applying an outer star or assertion.
    if hasattr(node, 'base'):
        count = node.max if node.max is not None else node.min + 1
        return max(1, count) * _expansion_size(node.base)
    if hasattr(node, 'inner'):
        return _expansion_size(node.inner)
    if hasattr(node, 'options'):
        return sum(map(_expansion_size, node.options))
    if hasattr(node, 'parts'):
        return sum(map(_expansion_size, node.parts))
    return 1


def format_conflict(patterns: tuple[str, ...]) -> tuple[int, int] | None:
    machines = []
    for pattern in patterns:
        parsed = interegular.parse_pattern(pattern)
        # Avoid expanding oversized counted repetitions into a state per digit.
        if _expansion_size(parsed) > 2048:
            raise ValueError("Format too large to check")
        machines.append(parsed.to_fsm())
    for left, right in combinations(range(len(patterns)), 2):
        if not machines[left].isdisjoint(machines[right]):
            return left + 1, right + 1
    return None


def main() -> None:
    # macOS rejects limits below the virtual address space already mapped at startup.
    if sys.platform != 'darwin':
        limit = 256 * 1024 * 1024
        resource.setrlimit(resource.RLIMIT_AS, (limit, limit))
    json.dump(format_conflict(json.load(sys.stdin)), sys.stdout)


if __name__ == '__main__':
    main()
