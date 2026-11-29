module.exports = {
  apps: [
    {
      name: 'trade-backend',
      script: './backend/src/index.js',
      cwd: __dirname,
      instances: 1,
      exec_mode: 'fork',
      env: {
        NODE_ENV: 'production',
        PORT: 4000,
      },
    },
    {
      name: 'trade-frontend',
      script: 'npm',
      args: 'run start',
      cwd: `${__dirname}/frontend`,
      instances: 1,
      exec_mode: 'fork',
      env: {
        NODE_ENV: 'production',
        PORT: 3000,
      },
    },
    {
      name: 'fd-payout-cron',
      script: './backend/scripts/fd-payout-cron.js',
      cwd: __dirname,
      instances: 1,
      exec_mode: 'fork',
      env: {
        NODE_ENV: 'production',
      },
    },
  ],
};
