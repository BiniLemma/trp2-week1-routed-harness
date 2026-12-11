"""Harbor agent for configuration Best: Harbor's built-in Pi agent plus the routed-harness extension.

It reuses harbor.agents.installed.pi.Pi unchanged (install, run, trajectory and token accounting) and only
adds one step: copying extension/routed-harness/ into ~/.pi/agent/extensions/ inside the task container,
where Pi auto-discovers global extensions. The run then selects the virtual model `routed/auto`.

Decision records land in /logs/agent/routed/ inside the container, which Harbor copies back to
<job>/<trial>/agent/routed/. The first record of every run is {"type": "plugin_loaded", ...}, which is the
proof that the plugin was loaded in a Harbor run.

Usage (from the repo root):
  PYTHONPATH=. harbor run ... -a harbor_agent.routed_pi:RoutedPi -m routed/auto --ak version=1.8.0

Written by Binyam Lemma (with an AI coding agent). Subclasses Harbor's Pi agent (Harbor, Apache-2.0).
"""
from __future__ import annotations

from pathlib import Path

from harbor.agents.installed.pi import Pi

EXTENSION_DIR = Path(__file__).resolve().parent.parent / "extension" / "routed-harness"
REMOTE_STAGING = "/tmp/routed-harness"


class RoutedPi(Pi):
    async def configure(self, environment) -> None:  # type: ignore[override]
        await super().configure(environment)
        await self.exec_as_root(environment, command=f"mkdir -p {REMOTE_STAGING} && chmod 755 {REMOTE_STAGING}")
        for path in sorted(EXTENSION_DIR.iterdir()):
            if path.is_file():
                await environment.upload_file(path, f"{REMOTE_STAGING}/{path.name}")
        await self.exec_as_root(environment, command=f"chmod -R a+rX {REMOTE_STAGING}")
        result = await self.exec_as_agent(
            environment,
            command=(
                'mkdir -p "$HOME/.pi/agent/extensions/routed-harness" && '
                f'cp {REMOTE_STAGING}/* "$HOME/.pi/agent/extensions/routed-harness/" && '
                'ls "$HOME/.pi/agent/extensions/routed-harness"'
            ),
        )
        self.logger.info("routed-harness installed: %s", (getattr(result, "stdout", "") or "").strip().replace("\n", " "))
