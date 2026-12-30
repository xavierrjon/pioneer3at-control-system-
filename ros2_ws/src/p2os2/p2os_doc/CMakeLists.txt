cmake_minimum_required(VERSION 3.10)
project(p2os_doc)
find_package(ament_cmake REQUIRED)

install(DIRECTORY 
   p2os_driver
   DESTINATION share/${PROJECT_NAME}
 
)

ament_package()
