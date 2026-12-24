/** Throw this from `onSubmit` to put your own words under an input: `throw new FormProblem({ name: t('nameTaken') })`. */
export class FormProblem extends Error {
  constructor(readonly fields: Record<string, string>) {
    super(Object.values(fields).join(' '));
    this.name = 'FormProblem';
  }
}
