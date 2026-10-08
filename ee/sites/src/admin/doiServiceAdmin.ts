export const DOI_SERVICE_TEST_INTENT = 'sites-doi-service-test-connection';

export type DoiServiceAdminConfig = {
  url: string;
  token: string;
  configProblem: { blocksRegistration: boolean; message: string } | null;
};

export type DoiServiceTestResult =
  { success: true; origin: string } | { error: { type: 'general'; message: string } };
