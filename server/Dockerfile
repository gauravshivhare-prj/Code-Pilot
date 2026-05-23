FROM node:22-alpine

WORKDIR /app

# Install Python and Node for the execution engine (since it's currently running via child_process)
RUN apk add --no-cache python3 g++ make

COPY package*.json ./
RUN npm install

COPY . .

EXPOSE 5000

CMD ["npm", "run", "start"]
