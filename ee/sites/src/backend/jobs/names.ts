export const DoiJobTypes = {
  /** Deposit one DoiDeposit's XML at Crossref. */
  CROSSREF_DEPOSIT: 'CROSSREF_DEPOSIT',
  /** Fetch a deposit's result from Crossref's submissionDownload. */
  CROSSREF_POLL: 'CROSSREF_POLL',
  /** Add a registered DOI to the DOI service so it resolves. */
  DOI_SERVICE_ADD: 'DOI_SERVICE_ADD',
  /** Fail the DOI attempt of a Crossref deposit or poll job that failed; runs as that job's failure dependent. */
  DOI_DEPOSIT_FAIL: 'DOI_DEPOSIT_FAIL',
  /** Email the attempt's starter its outcome. */
  DOI_NOTIFY: 'DOI_NOTIFY',
} as const;
