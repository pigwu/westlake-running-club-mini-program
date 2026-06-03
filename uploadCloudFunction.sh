if [ -z "${cloudEnvId}" ]; then
  echo "Please set cloudEnvId before deploying cloud functions."
  exit 1
fi

${installPath} cloud functions deploy --e ${cloudEnvId} --n login getLeaderboard submitCheckin confirmCheckin publishActivity --r --project ${projectPath}
