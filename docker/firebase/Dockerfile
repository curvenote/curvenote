# Firebase Auth emulator for SCMS development (no Java: only the Auth emulator runs).
FROM node:22-slim

RUN npm install -g firebase-tools@15.34.0 && npm cache clean --force

WORKDIR /emulator
COPY firebase.json start.sh ./

EXPOSE 9099
CMD ["sh", "/emulator/start.sh"]
