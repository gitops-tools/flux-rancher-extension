import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

// Loaded with requireActual so the build's type check does not follow it (js-yaml ships no types).
const yaml = jest.requireActual<{ load(src: string): unknown }>('js-yaml');

const ROOT = path.join(__dirname, '..', '..');

type Step = { id?: string; run?: string };
type Workflow = { jobs: Record<string, { steps: Step[] }> };

const workflow = yaml.load(fs.readFileSync(path.join(ROOT, '.github/workflows/publish-image.yml'), 'utf8')) as Workflow;
const stepById = (id: string): Step => {
  const step = workflow.jobs['publish-image'].steps.find((s) => s.id === id);

  if (!step) {
    throw new Error(`no step with id ${ id }`);
  }

  return step;
};

/** Run a workflow step's script the way Actions does (`bash -e -o pipefail`), in a repo at `version`. */
function runStep(step: Step, tag: string, version: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'publish-workflow-'));
  const output = path.join(dir, 'github-output');

  fs.mkdirSync(path.join(dir, 'scripts'));
  fs.copyFileSync(path.join(ROOT, 'scripts/check-release-tag.sh'), path.join(dir, 'scripts/check-release-tag.sh'));
  fs.mkdirSync(path.join(dir, 'pkg/flux'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ version }));
  fs.writeFileSync(path.join(dir, 'pkg/flux/package.json'), JSON.stringify({ version }));
  fs.writeFileSync(output, '');

  const result = spawnSync('bash', ['-e', '-o', 'pipefail', '-c', step.run as string], {
    cwd:      dir,
    encoding: 'utf8',
    env:      {
      ...process.env, TAG: tag, GITHUB_OUTPUT: output
    }
  });

  return { ...result, output: fs.readFileSync(output, 'utf8') };
}

describe('publish-image workflow: tag check step', () => {
  it('fails the step when the tag does not match the package version', () => {
    const result = runStep(stepById('version'), 'v0.0.10', '0.1.10');

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('package.json is 0.1.10');
  });

  it('passes for a matching tag and records the version as a step output', () => {
    const result = runStep(stepById('version'), 'v0.1.10', '0.1.10');

    expect(result.status).toBe(0);
    expect(result.output).toBe('version=0.1.10\n');
  });
});
